import {
  app,
  MessageChannelMain,
  type MessagePortMain,
  utilityProcess,
  type UtilityProcess
} from "electron"
import { assert, getValue, isNumber, isString } from "@3fv/guard"
import Fs from "fs"
import { Deferred } from "@3fv/deferred"
// lodash-module: lodash is CommonJS and Node's ESM loader cannot read its named exports, so the function comes from its own module
import defaults from "lodash/defaults.js"
import Tracer from "tracer"
import { asOption, Future } from "@3fv/prelude-ts"
import { match } from "ts-pattern"
import * as UPM from "../common/index.js"

/** Writes what the service does. */
const log = Tracer.colorConsole({ level: "info" })

/**
 * Contains & Manages a `Utility/Process`
 * providing simplified messaging & event
 * propagation.
 */
export class UPMMainService<
  ReqMap extends UPM.MessageRequestMap = UPM.AnyRequestMap,
  MType extends UPM.MessageRequestNames<ReqMap> =
    UPM.MessageRequestNames<ReqMap>
> implements UPM.IMessageClient<ReqMap, MType> {
  /**
   * As this container/wrapper implements `IMessageClient`, it needs to
   * provide a `clientId`, which is constant in the main process.
   */
  readonly clientId: string = "main"

  /**
   * Send an event as `fire-and-forget`.
   *
   * @param data what the event carries
   * @param port the port the event is posted to, the process by default
   */
  sendEvent(data: UPM.AnyData, port: UPM.Port = this.childProcess_): void {
    port.postMessage(UPM.createEventEnvelope(this.generateMessageId(), data))
  }

  /**
   * Register a handler for events the service pushes to the main process
   * (`UPMNodeProcess.sendEvent`).
   *
   * @param handler called with the data of every event
   * @returns a function which removes the handler
   */
  addEventHandler(handler: UPM.ClientEventHandler): () => void {
    return this.eventHandlers_.add(handler)
  }

  /**
   * Remove a handler registered with `addEventHandler`.
   *
   * @param handler the registered handler
   */
  removeEventHandler(handler: UPM.ClientEventHandler): void {
    this.eventHandlers_.remove(handler)
  }

  /**
   * Register a handler for the exit of the service, whether it follows a
   * `stop()` (`expected`) or the process exited on its own.
   *
   * @param handler called with the exit of the service
   * @returns a function which removes the handler
   */
  addExitHandler(handler: UPM.ServiceExitHandler): () => void {
    return this.exitHandlers_.add(handler)
  }

  /**
   * Remove a handler registered with `addExitHandler`.
   *
   * @param handler the registered handler
   */
  removeExitHandler(handler: UPM.ServiceExitHandler): void {
    this.exitHandlers_.remove(handler)
  }

  /**
   * Send request.
   *
   * @param type the name of the request
   * @param args the arguments of the request
   */
  async executeRequest<
    Type extends MType,
    R extends UPM.MessageRequestReturnType<ReqMap, Type> =
      UPM.MessageRequestReturnType<ReqMap, Type>
  >(type: Type, ...args: UPM.MessageRequestParams<ReqMap, Type>): Promise<R> {
    assert(!!this.childProcess_, "The process is not running")
    const messageId = this.generateMessageId(),
      request = UPM.createRequestEnvelope<ReqMap, Type>(type, messageId, args)

    return this.pendingRequests_.execute<R>(messageId, () =>
      this.childProcess_.postMessage(request)
    )
  }

  /** Has no effect: the main process does not close its own client. */
  close(): void {
    log.warn("Close has no effect when called via the main process")
  }

  /** Resolves when ready. */
  whenReady(): Promise<UPM.IMessageClient<ReqMap, MType>> {
    return this.init()
  }

  /** Return a simple proxy facade wrapping `executeRequest` into individual methods. */
  getServiceClient(): UPM.IServiceClient<ReqMap, MType> {
    return UPM.createServiceClient(this)
  }

  /** What the service was created with. */
  private readonly config_: UPM.CreateServiceConfig

  /** Settles when the process spawned or failed to. */
  private readyDeferred_: Deferred<this> = null

  /** Settles with the exit code once `stop()` kills the process. */
  private killDeferred_: Deferred<number> = null

  /** Used to generate ids. */
  private messageIdSeq_ = 0

  /** The `utilityProcess` of the service. */
  private childProcess_: UtilityProcess = null

  /** The requests that wait for their response. */
  private readonly pendingRequests_: UPM.PendingRequests

  /** Handlers for events pushed by the service. */
  private eventHandlers_ = new UPM.ClientEventHandlers()

  /** Handlers for the exit of the service. */
  private exitHandlers_ = new UPM.ServiceExitHandlers()

  /** The channels of the clients, by `clientId`. */
  private messageChannels_ = new Map<string, MessageChannelMain>()

  /**
   * Clients created with `createMainClient`, by `clientId`; each is
   * closed with its channel so its pending requests are rejected.
   */
  private mainClients_ = new Map<string, UPM.MessagePortClient<ReqMap, MType>>()

  /**
   * The process exited: after `stop()` this settles it, otherwise the
   * process crashed and every request and channel is dropped.
   *
   * @param code the exit code of the process
   */
  private onServiceExit(code: number): void {
    log.warn(`Service Exit (code=${code})`)
    const deferred = this.killDeferred_
    if (deferred) {
      match(deferred.isSettled())
        .with(true, () =>
          log.warn(`kill deferred is already settled (code=${code})`)
        )
        .otherwise(() => deferred.resolve(code))
      this.exitHandlers_.dispatch({ code, expected: true })
      return
    }
    this.killDeferred_ = Deferred.resolve(code)

    this.pendingRequests_.cancelAll()
    this.removeAllMessageChannels()
    this.exitHandlers_.dispatch({ code, expected: false })
  }

  /**
   * Returned client side port (for Renderer).
   *
   * @param clientId identifies the client to the service
   */
  createMessageChannel(clientId: string): MessagePortMain {
    assert(
      this.readyDeferred_.isFulfilled(),
      `Service (${this.serviceName}) is not fulfilled or has an error`
    )
    const channel = new MessageChannelMain(),
      { port1, port2 } = channel

    this.messageChannels_.set(clientId, channel)
    try {
      this.childProcess_.postMessage(
        {
          message: {
            channel: UPM.IPCChannel.UPM_SERVICE_NEW_CLIENT,
            payload: { clientId }
          }
        },
        [port1]
      )
    } catch (err) {
      log.error(`Unable to create channel id=${clientId}`, err)
      this.closeMessageChannel(clientId, channel)
      throw err
    }
    return port2
  }

  /**
   * Create a port client for the main process
   * (useful to avoid congestion on default child_process channel).
   *
   * @param clientId identifies the client to the service
   */
  createMainClient(clientId: string): UPM.MessagePortClient<ReqMap, MType> {
    const client = new UPM.MessagePortClient<ReqMap, MType>(
      clientId,
      this.createMessageChannel(clientId)
    )
    this.mainClients_.set(clientId, client)
    return client
  }

  /** Service is still in a healthy/running/runnable state. */
  get isRunning(): boolean {
    return !this.killDeferred_
  }

  /** Stop the service (kill). */
  async stop(): Promise<void> {
    await this.kill()
  }

  /** Resource management & cleanup. */
  async [Symbol.asyncDispose](): Promise<void> {
    await this.stop()
  }

  /** Initialize the service. */
  private async init(): Promise<this> {
    if (this.readyDeferred_) {
      return this.readyDeferred_.promise
    }
    const deferred = (this.readyDeferred_ = new Deferred<this>())

    try {
      // BUILD ADDITIONAL FORK OPTIONS
      const exitListener = (code: number) => {
          if (code !== 0) {
            deferred.reject(
              new Error(`process exited with code ${code} upon starting`)
            )
          }
        },
        spawnListener = async () => {
          this.childProcess_.off("exit", exitListener)
          this.childProcess_.on("exit", this.onServiceExit.bind(this))
          this.childProcess_.on("message", this.onMessage.bind(this))
          deferred.resolve(this)
        },
        childProcessOptions = asOption(this.config_.inspect)
          .filter(it => it !== false)
          .map(it => ({
            execArgv: [
              match(it as UPM.ServiceInspectConfig)
                .when(isNumber, port => `--inspect=${port}`)
                .otherwise(({ port, break: shouldBreak }) => {
                  const ext = shouldBreak ? "-brk" : ""
                  return `--inspect${ext}=${port}`
                })
            ]
          }))
          .getOrElse(null)

      // FORK
      this.childProcess_ = utilityProcess
        .fork(this.entryFile, [], {
          ...childProcessOptions,
          serviceName: this.serviceName,
          env: {
            ...process.env,
            IN_CHILD_PROCESS: "true",
            APP_NAME: app.name
          }
        })
        .on("spawn", spawnListener)
        .on("exit", exitListener)

      await deferred.promise
    } catch (err) {
      deferred.reject(err)
    }

    return deferred.promise
  }

  /**
   * Handles what the service posts on its parent port:
   * `results` of `executeRequest(...)` & events pushed
   * with `UPMNodeProcess.sendEvent(...)`.
   *
   * @param payloadOrEnvelope the service posts a `NodeEnvelope`
   */
  private onMessage(
    payloadOrEnvelope: UPM.Message<ReqMap> | UPM.NodeMessage<ReqMap>
  ): void {
    const payload = UPM.toPayload<ReqMap>(payloadOrEnvelope)

    // EVENT PUSHED BY THE SERVICE
    if (payload.kind === UPM.MessageKind.EVENT) {
      log.debug(
        `Event received from service (${this.serviceName},messageId=${payload.messageId})`
      )
      this.eventHandlers_.dispatch(payload.eventData)
      return
    }

    this.pendingRequests_.settle(payload as UPM.Message)
  }

  /**
   * Close a message channel.
   *
   * @param id the `clientId` of the channel
   * @param channel the channel to close
   */
  private closeMessageChannel(id: string, channel: MessageChannelMain): void {
    this.messageChannels_.delete(id)

    // A MAIN PROCESS CLIENT ON THIS CHANNEL REJECTS ITS PENDING REQUESTS
    const client = this.mainClients_.get(id)
    if (client) {
      this.mainClients_.delete(id)
      getValue(() => client.close())
    }

    ;[channel.port1, channel.port2].forEach(p => {
      getValue(() => p.close())
    })
  }

  /** Kill the service. */
  private async kill(): Promise<number> {
    if (
      !this.readyDeferred_?.isFulfilled() ||
      !this.childProcess_ ||
      this.killDeferred_
    ) {
      log.error("Service is not ready OR the process is not running")
      return this.killDeferred_?.promise ?? Promise.resolve<number>(0)
    }

    const killDeferred = (this.killDeferred_ = new Deferred<number>()),
      childProcess = this.childProcess_

    // CANCEL ALL PENDING MESSAGES & REMOVE ALL CHANNELS
    this.pendingRequests_.cancelAll()
    this.removeAllMessageChannels()

    try {
      childProcess.kill()
    } catch (err) {
      log.error("Unable to kill utility process", err)
      killDeferred.reject(err)
    }

    return await killDeferred.promise
  }

  /** Close all message channels. */
  private removeAllMessageChannels(): void {
    for (const [id, channel] of [...this.messageChannels_.entries()]) {
      this.closeMessageChannel(id, channel)
    }
  }

  /** Generate next message id. */
  private generateMessageId(): number {
    return this.messageIdSeq_++
  }

  /**
   * Construct a new service.
   *
   * @param serviceName the name of the service
   * @param entryFile the module the `utilityProcess` runs
   * @param options how the service is created
   */
  constructor(
    readonly serviceName: string,
    readonly entryFile: string,
    options: UPM.CreateServiceOptions = {}
  ) {
    assert(
      isString(entryFile) && Fs.existsSync(entryFile),
      `entry file must be provided (${entryFile})`
    )

    this.pendingRequests_ = new UPM.PendingRequests(
      `The request to service (${serviceName}) was removed before a response arrived`
    )
    this.config_ = defaults(
      { ...options },
      UPM.createCreateServiceDefaultOptions(serviceName)
    )

    Future.of(this.init()).onFailure(err =>
      log.error(`Failed to init utility process`, err)
    )
  }
}
