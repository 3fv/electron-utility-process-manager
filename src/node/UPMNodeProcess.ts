import { assert } from "@3fv/guard"
import { match } from "ts-pattern"
import Tracer from "tracer"
import { Future } from "@3fv/prelude-ts"
import * as UPM from "../common/index.js"

/** Writes what the `utilityProcess` receives and sends. */
const log = Tracer.colorConsole({ level: "info" })

/**
 * `clientId` of the main process, which is
 * reached through `process.parentPort`.
 */
export const MainClientId = "main"

/** The `utilityProcess` side of a service: answers requests and pushes events. */
export class UPMNodeProcess {
  /** The port to the main process. */
  readonly processPort = process.parentPort

  /** The ports of the clients, by `clientId`. */
  private readonly clientPorts_ = new Map<string, Electron.MessagePortMain>()

  /** The functions that answer requests, by request name. */
  private readonly requestHandlers_ = new Map<string, UPM.RequestHandler>()

  /** The handlers of the events clients post. */
  private readonly eventHandlers_ = Array<UPM.EventHandler>()

  /** Used to generate ids. */
  private messageIdSeq_ = 0

  /**
   * A client announced itself with a port.
   *
   * @param clientId the id of the client
   * @param port the port the client talks through
   */
  private onServiceClientPort(
    clientId: string,
    port: Electron.MessagePortMain
  ): void {
    log.info(`Received new client port for clientId (${clientId})`)

    // A CLIENT WHICH RECONNECTS (i.e. A RELOADED RENDERER) REPLACES ITS PORT
    const existingPort = this.clientPorts_.get(clientId)
    if (existingPort) {
      log.warn(`Replacing the port registered for clientId (${clientId})`)
      this.clientPorts_.delete(clientId)
      existingPort.close()
    }
    this.clientPorts_.set(clientId, port)

    port.on("message", (ev: Electron.MessageEvent) => {
      const { channel, payload } = (ev.data?.message ??
        ev.data) as UPM.NodeEnvelope
      log.debug(`Message received on client port (${clientId})`, ev.data)

      assert(
        channel === UPM.IPCChannel.UPM_SERVICE_MESSAGE,
        `Only IPCChannel.UPM_SERVICE_MESSAGE are allowed on client ports: ${channel}`
      )
      Future.of(this.onServiceMessage(clientId, port, payload)).onFailure(err =>
        log.error(`Unable to handle message`, err)
      )
    })

    port.on("close", () => {
      if (this.clientPorts_.get(clientId) === port) {
        this.clientPorts_.delete(clientId)
      }
    })

    port.start()
  }

  /**
   * A client posted a request or an event.
   *
   * @param clientId the id of the client
   * @param port the port the answer is posted to
   * @param payload the message
   */
  private async onServiceMessage(
    clientId: string,
    port: UPM.Port,
    payload: UPM.Message
  ): Promise<void> {
    log.debug(`onServiceMessage from (clientId=${clientId})`, payload)
    const { messageId, kind } = payload

    await match(kind)
      .with(UPM.MessageKind.REQUEST, () => this.onRequest(port, payload))
      .with(UPM.MessageKind.EVENT, () => this.onEvent(clientId, port, payload))
      .otherwise(async () => {
        log.error(`Message kind (${kind}) is invalid here (${messageId})`)
      })
  }

  /**
   * Answer a request with the result of its handler, or with its error.
   *
   * @param port the port the response is posted to
   * @param payload the request
   */
  private async onRequest(port: UPM.Port, payload: UPM.Message): Promise<void> {
    const { messageId, args } = payload,
      type = payload.type as string

    try {
      assert(
        this.requestHandlers_.has(type),
        `Unknown request handler (${type})`
      )

      const handler = this.requestHandlers_.get(type),
        result = await handler(type, messageId, ...args)

      port.postMessage(UPM.createResponseEnvelope(type, messageId, result))
    } catch (err) {
      log.error(`Unable to handle message`, err)
      port.postMessage(UPM.createErrorResponseEnvelope(type, messageId, err))
    }
  }

  /**
   * Offer an event to the event handlers, until one handles it.
   *
   * @param clientId the id of the client
   * @param port the port of the client
   * @param payload the event
   */
  private async onEvent(
    clientId: string,
    port: UPM.Port,
    payload: UPM.Message
  ): Promise<void> {
    const { messageId, eventData } = payload

    try {
      for (const handler of this.eventHandlers_) {
        if ((await handler(clientId, port, eventData)) === true) {
          log.debug(`Successfully handled (${messageId}) event`)
          return
        }
      }
    } catch (err) {
      log.error(`Unable to handle event (${messageId})`, err)
    }
  }

  /**
   * The main process posted a message.
   *
   * @param port the port to the main process
   * @param message what the main process posted
   */
  private onMessage(port: UPM.Port, message: Electron.MessageEvent): void {
    log.debug(`Message received on utilityProcess`, message.data)
    const { channel, payload } = (message.data?.message ??
      message.data) as UPM.NodeEnvelope

    match(channel)
      .with(UPM.IPCChannel.UPM_SERVICE_MESSAGE, () =>
        this.onServiceMessage(MainClientId, port, payload)
      )
      .with(UPM.IPCChannel.UPM_SERVICE_NEW_CLIENT, () =>
        this.onServiceClientPort(payload.clientId, message.ports[0])
      )
      .otherwise(unknownChannel => {
        log.error(`Unknown channel (${unknownChannel})`)
      })
  }

  /** Listens to the main process. */
  private constructor() {
    this.processPort.on("message", (message: Electron.MessageEvent) =>
      this.onMessage(this.processPort, message)
    )
  }

  /**
   * Register the function that answers a request.
   *
   * @param type the name of the request
   * @param handler answers the request
   */
  addRequestHandler<
    ReqMap extends UPM.MessageRequestMap = UPM.AnyRequestMap,
    Type extends UPM.MessageRequestNames<ReqMap> =
      UPM.MessageRequestNames<ReqMap>
  >(type: Type, handler: UPM.RequestHandler<ReqMap, Type>): void {
    log.info(`Registering request handler for type (${type.toString()})`)
    this.requestHandlers_.set(type as string, handler)
  }

  /**
   * Register a handler for the events clients post.
   *
   * @param handler returns true when it handled the event
   */
  addEventHandler(handler: UPM.EventHandler): void {
    log.info(`Registering event handler`)
    this.eventHandlers_.push(handler)
  }

  /**
   * The `clientId` of every client which can currently
   * be pushed an event: the main process (`MainClientId`)
   * and each client with an open port.
   */
  get clientIds(): string[] {
    return [MainClientId, ...this.clientPorts_.keys()]
  }

  /**
   * Push an event from the `utilityProcess` to its clients
   * as `fire-and-forget`; a client receives it through
   * the handlers it registered with `addEventHandler`.
   *
   * @param data any structured-cloneable value
   * @param clientIds the clients to push to, every client
   *   (the main process included) when none are given
   * @returns the `clientId` of each client the event was posted to
   */
  sendEvent(data: UPM.AnyData, ...clientIds: string[]): string[] {
    const messageId = this.messageIdSeq_++,
      envelope = UPM.createEventEnvelope(messageId, data),
      targetIds = clientIds.length ? [...new Set(clientIds)] : this.clientIds,
      sentIds = Array<string>()

    for (const clientId of targetIds) {
      const port =
        clientId === MainClientId
          ? this.processPort
          : this.clientPorts_.get(clientId)
      if (!port) {
        log.warn(
          `Unable to send event (${messageId}), no port for clientId (${clientId})`
        )
        continue
      }

      try {
        port.postMessage(envelope)
        sentIds.push(clientId)
      } catch (err) {
        log.error(
          `Unable to send event (${messageId}) to clientId (${clientId})`,
          err
        )
      }
    }

    log.debug(`Sent event (${messageId}) to clients`, sentIds)
    return sentIds
  }

  // jscpd:ignore-start: each class holds its own private static instance, which a shared helper cannot reach
  /** The one instance of the process. */
  private static sInstance_: UPMNodeProcess = null

  /** Get the singleton instance. */
  static get(): UPMNodeProcess {
    if (!this.sInstance_) {
      this.sInstance_ = new UPMNodeProcess()
    }

    return this.sInstance_
  }
  // jscpd:ignore-end
}

/** The `utilityProcess` side of the service in this process. */
export const upmNodeProcess = UPMNodeProcess.get()

/** The default export of the entry point: the node process singleton. */
export default upmNodeProcess
