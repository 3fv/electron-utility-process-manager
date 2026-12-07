import { isDefined, isFunction } from "@3fv/guard"
import Tracer from "tracer"
import { isMessagePort, isUtilityProcess } from "./guards.js"
import { ClientEventHandlers } from "./events.js"
import { toCancelledError } from "./errors.js"
import {
  createEventEnvelope,
  createRequestEnvelope,
  toPayload
} from "./envelopeUtils.js"
import { PendingRequests } from "./PendingRequests.js"
import {
  type AnyData,
  type ClientEventHandler,
  type Message,
  MessageKind,
  type MessageRequestFn,
  type MessageRequestMap,
  type MessageRequestNames,
  type MessageRequestParams,
  type MessageRequestReturnType,
  type Port
} from "./types.js"

/** Writes what the clients do. */
const log = Tracer.colorConsole({ level: "info" })

/**
 * Service client interface maps a `MessageRequestMap`
 * to its functional methods.
 */
export type IServiceClient<
  ReqMap extends MessageRequestMap,
  MType extends MessageRequestNames<ReqMap> = MessageRequestNames<ReqMap>
> = { [Type in MType]: MessageRequestFn<ReqMap, Type> }

/** Messaging client interface. */
export interface IMessageClient<
  ReqMap extends MessageRequestMap,
  MType extends MessageRequestNames<ReqMap> = MessageRequestNames<ReqMap>
> {
  /** Get the clientId for the underlying port. */
  get clientId(): string

  /**
   * A very low level function for sending any data to the `utilityProcess`.
   *
   * @param data what the event carries
   */
  sendEvent(data: AnyData): void

  /**
   * Register a handler for events pushed by the `utilityProcess`
   * (`UPMNodeProcess.sendEvent`).
   *
   * @param handler called with the data of every event
   * @returns a function which removes the handler
   */
  addEventHandler(handler: ClientEventHandler): () => void

  /**
   * Remove a handler registered with `addEventHandler`.
   *
   * @param handler the registered handler
   */
  removeEventHandler(handler: ClientEventHandler): void

  /**
   * Execute a request, with a response expected.
   *
   * @param type the name of the request
   * @param args determined by the typed `MessageRequestMap` and `Type` parameters
   */
  executeRequest<
    Type extends MType,
    R extends MessageRequestReturnType<ReqMap, Type> = MessageRequestReturnType<
      ReqMap,
      Type
    >
  >(
    type: Type,
    ...args: MessageRequestParams<ReqMap, Type>
  ): Promise<R>

  /** Close the message client. */
  close(): void

  /** Resolve when the client is ready to use. */
  whenReady(): Promise<IMessageClient<ReqMap, MType>>

  /** Get the service client from the message client. */
  getServiceClient(): IServiceClient<ReqMap, MType>
}

/**
 * Return a simple proxy facade wrapping `executeRequest` of a client into
 * individual methods.
 *
 * @param client the client the requests are sent with, once it is ready
 */
export function createServiceClient<
  ReqMap extends MessageRequestMap,
  MType extends MessageRequestNames<ReqMap> = MessageRequestNames<ReqMap>
>(client: IMessageClient<ReqMap, MType>): IServiceClient<ReqMap, MType> {
  // any-boundary: the proxy target is empty and the arguments are typed by the request map of the service client
  return new Proxy<IServiceClient<ReqMap, MType>>({} as any, {
    get: (_target, prop) =>
      prop === "then"
        ? undefined
        : async (...args: any[]) => {
            const ready = await client.whenReady()
            return ready.executeRequest(prop as MType, ...(args as any))
          }
  })
}

/**
 * Generic `MessagePort` client implementation, which is functional in any
 * process.
 *
 * > NOTE: Aside from the main and renderer processes, an `utilityProcess`
 * > could potentially also use this client to communicate with a separate
 * > `utilityProcess`.
 */
export class MessagePortClient<
  ReqMap extends MessageRequestMap,
  MType extends MessageRequestNames<ReqMap> = MessageRequestNames<ReqMap>
> implements IMessageClient<ReqMap, MType> {
  /** Used to generate ids. */
  private idSequence_: number = 0

  /** The requests that wait for their response. */
  private readonly pendingRequests_ = new PendingRequests(
    "The request was removed before a response arrived"
  )

  /** Handlers for events pushed by the `utilityProcess`. */
  private readonly eventHandlers_ = new ClientEventHandlers()

  /** Set once the client is closed, or its port closed. */
  private closed_: boolean = false

  /** Get the next `messageId`. */
  private generateMessageId(): number {
    return this.idSequence_++
  }

  /**
   * The port closed or the `utilityProcess` exited, no response can arrive
   * anymore, so every pending request is rejected.
   */
  private onPortClose(): void {
    if (this.closed_) {
      return
    }
    this.closed_ = true
    this.pendingRequests_.cancelAll(
      `The port of client (${this.clientId}) closed before a response arrived`
    )
  }

  /**
   * Handle messages posted by the `utilityProcess` via either
   * `process.parentPort` or a specific `MessagePort`.
   *
   * @param envelopeOrData what the port delivered
   */
  // any-boundary: the transport delivers a message event, an envelope or a payload
  private onMessage(envelopeOrData: any): void {
    const payload = toPayload<ReqMap>(
      isDefined(envelopeOrData?.["data"])
        ? envelopeOrData["data"]
        : envelopeOrData
    )

    // EVENT PUSHED BY THE `utilityProcess`
    if (payload.kind === MessageKind.EVENT) {
      log.debug(
        `Event received (clientId=${this.clientId},messageId=${payload.messageId})`
      )
      this.eventHandlers_.dispatch(payload.eventData)
      return
    }

    this.pendingRequests_.settle(payload as Message)
  }

  /**
   * Send an event as `fire-and-forget`.
   *
   * @param data what the event carries
   */
  sendEvent(data: AnyData): void {
    this.port.postMessage(createEventEnvelope(this.generateMessageId(), data))
  }

  /**
   * Register a handler for events pushed by the `utilityProcess`.
   *
   * @param handler called with the data of every event
   * @returns a function which removes the handler
   */
  addEventHandler(handler: ClientEventHandler): () => void {
    return this.eventHandlers_.add(handler)
  }

  /**
   * Remove a handler registered with `addEventHandler`.
   *
   * @param handler the registered handler
   */
  removeEventHandler(handler: ClientEventHandler): void {
    this.eventHandlers_.remove(handler)
  }

  /**
   * Send a request and wait for its response.
   *
   * @param type the name of the request
   * @param args the arguments of the request
   */
  async executeRequest<
    Type extends MType,
    R extends MessageRequestReturnType<ReqMap, Type> = MessageRequestReturnType<
      ReqMap,
      Type
    >
  >(type: Type, ...args: MessageRequestParams<ReqMap, Type>): Promise<R> {
    if (this.closed_) {
      throw toCancelledError(`The client (${this.clientId}) is closed`)
    }

    const messageId = this.generateMessageId(),
      request = createRequestEnvelope<ReqMap, Type>(type, messageId, args)

    return this.pendingRequests_.execute<R>(
      messageId,
      () => this.port.postMessage(request),
      `The request (${String(type)}) timed out`
    )
  }

  /**
   * Close the client: every pending request is rejected with a
   * `UPMRequestError` (`code` is `RequestCancelledCode`), later requests are
   * rejected the same way and the port is closed.
   */
  close(): void {
    if (this.closed_) {
      return
    }
    this.closed_ = true
    this.pendingRequests_.cancelAll(
      `The client (${this.clientId}) was closed before a response arrived`
    )
    if (isMessagePort(this.port)) {
      this.port.close()
    }
  }

  /** Resolves with the client: a port is ready when the client is created. */
  whenReady(): Promise<this> {
    return Promise.resolve(this)
  }

  /** Return a simple proxy facade wrapping `executeRequest` into individual methods. */
  getServiceClient(): IServiceClient<ReqMap, MType> {
    return createServiceClient(this)
  }

  /**
   * Create a new `MessagePortClient`.
   *
   * @param clientId identifies the client to the `utilityProcess`
   * @param port the port the client talks through
   */
  constructor(
    readonly clientId: string,
    readonly port: Port
  ) {
    if (!isMessagePort(port) && !isUtilityProcess(port)) {
      log.error("Invalid port", port)
      throw new Error("Invalid port")
    }

    // A `MessagePort` reports the loss of its other end with `close`,
    // a `UtilityProcess` its end with `exit`
    // any-boundary: Electron's ports and the DOM's `MessagePort` share no listener type
    const closeEvent = isMessagePort(port) ? "close" : "exit",
      listenable = port as any,
      subscribe = (
        isFunction(listenable.addEventListener)
          ? listenable.addEventListener
          : listenable.on
      ).bind(listenable)

    subscribe("message", this.onMessage.bind(this))
    subscribe(closeEvent, this.onPortClose.bind(this))
    if (isMessagePort(port)) {
      port.start()
    }
  }
}
