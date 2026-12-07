import type { UtilityProcess } from "electron"
import type { Deferred } from "@3fv/deferred"
import type { MessageError } from "./errors.js"

/** The values the library uses when a caller gives none. */
export const Defaults = {
  /** The time, in milliseconds, a request waits for its response. */
  RequestTimeout: 120_000
}

/** What a message carries. The values are the wire names, shared by every process. */
export enum MessageKind {
  /** Data pushed to the peer, without a response. */
  EVENT = "EVENT",
  /** A call the peer answers with a response. */
  REQUEST = "REQUEST",
  /** The answer to a request. */
  RESPONSE = "RESPONSE"
}

/** The channels messages travel on. The values are the wire names, shared by every process. */
export enum IPCChannel {
  /** Requests, responses and events between a client and a service. */
  UPM_SERVICE_MESSAGE = "UPM_SERVICE_MESSAGE",
  /** The announcement of a new client and its port. */
  UPM_SERVICE_NEW_CLIENT = "UPM_SERVICE_NEW_CLIENT"
}

// any-boundary: a request map is whatever the application declares, so the default accepts every map
/** A request map when the application does not declare one. */
export type AnyRequestMap = any

// any-boundary: the data a message carries is whatever the application sends, any structured-cloneable value
/** The data of a message: any structured-cloneable value. */
export type AnyData = any

/** A function that answers one request. */
export type MessageRequestFnBase = (...args: AnyData[]) => Promise<AnyData>

/** The base of every request map: the names of the requests and their functions. */
export interface MessageRequestMap {}

/** The names of the requests of a request map. */
export type MessageRequestNames<ReqMap extends MessageRequestMap> = keyof ReqMap

/** The function of the request `Name`. */
export type MessageRequestFn<
  ReqMap extends MessageRequestMap,
  Name extends MessageRequestNames<ReqMap>
> = ReqMap[Name] extends infer Fn extends MessageRequestFnBase ? Fn : never

/** The parameters of the request `Name`. */
export type MessageRequestParams<
  ReqMap extends MessageRequestMap,
  Name extends MessageRequestNames<ReqMap>
> = ReqMap[Name] extends MessageRequestFnBase ? Parameters<ReqMap[Name]> : never

/** The result of the request `Name`. */
export type MessageRequestReturnType<
  ReqMap extends MessageRequestMap,
  Name extends MessageRequestNames<ReqMap>
> = ReqMap[Name] extends MessageRequestFnBase
  ? Awaited<ReturnType<ReqMap[Name]>>
  : never

/** A request, a response or an event. */
export interface Message<
  ReqMap extends MessageRequestMap = AnyRequestMap,
  Type extends MessageRequestNames<ReqMap> = MessageRequestNames<ReqMap>,
  Args extends MessageRequestParams<ReqMap, Type> = MessageRequestParams<
    ReqMap,
    Type
  >,
  R extends MessageRequestReturnType<ReqMap, Type> = MessageRequestReturnType<
    ReqMap,
    Type
  >
> {
  /** The name of the request. */
  type: Type
  /** What the message is. */
  kind: MessageKind
  /** Pairs a response with its request. */
  messageId: number
  /** The data of an event. */
  eventData?: AnyData
  /** The arguments of a request. */
  args?: Args
  /** The result of a response. */
  result?: R
  /** The message of the error a response reports. */
  error?: string
  /** The structured form of `error` (`code`, `details`, ...): present whenever `error` is. */
  errorDetail?: MessageError
}

/** A message and the channel it travels on. */
export interface NodeEnvelope<Payload extends object = AnyData> {
  /** The channel of the message. */
  channel: IPCChannel
  /** The message. */
  payload: Payload
}

/** Answers a request in the `utilityProcess`. */
export type RequestHandler<
  ReqMap extends MessageRequestMap = AnyRequestMap,
  Type extends MessageRequestNames<ReqMap> = MessageRequestNames<ReqMap>,
  Args extends MessageRequestParams<ReqMap, Type> = MessageRequestParams<
    ReqMap,
    Type
  >,
  R extends MessageRequestReturnType<ReqMap, Type> = MessageRequestReturnType<
    ReqMap,
    Type
  >
> = (type: Type, messageId: number, ...args: Args) => Promise<R>

/** A message in its envelope. */
export type NodeMessage<
  ReqMap extends MessageRequestMap = AnyRequestMap,
  Type extends MessageRequestNames<ReqMap> = MessageRequestNames<ReqMap>
> = NodeEnvelope<Message<ReqMap, Type>>

/** A request that waits for its response. */
export interface PendingRequestMessage<
  ReqMap extends MessageRequestMap = AnyRequestMap,
  Type extends MessageRequestNames<ReqMap> = MessageRequestNames<ReqMap>,
  R extends MessageRequestReturnType<ReqMap, Type> = MessageRequestReturnType<
    ReqMap,
    Type
  >
> {
  /** Settles with the response. */
  deferred: Deferred<R>
  /** The timer that cancels the request when no response arrives. */
  timeoutId: ReturnType<typeof setTimeout>
  /** Pairs the response with the request. */
  messageId: number
}

/**
 * Handles an event a client posted to the `utilityProcess`.
 *
 * @returns true if the event was handled, false if not
 */
export type EventHandler = (
  clientId: string,
  port: Port,
  payload: AnyData
) => boolean

/** Handles an event pushed by the `utilityProcess` to a client (`UPMNodeProcess.sendEvent`). */
export type ClientEventHandler = (data: AnyData) => void

/** Describes the exit of a service (`utilityProcess`). */
export interface ServiceExitEvent {
  /** The exit code of the process. */
  code: number
  /**
   * `true` when the exit follows a `stop()`, `false` when the process exited
   * on its own (crash, ...).
   */
  expected: boolean
}

/** Handles the exit of a service (`UPMMainService.addExitHandler`). */
export type ServiceExitHandler = (event: ServiceExitEvent) => void

/** Port of any kind. */
export type Port =
  MessagePort | Electron.MessagePortMain | Electron.ParentPort | UtilityProcess

/** An inspector port and whether the process waits for the debugger to attach. */
export interface ServiceInspectPort {
  /** The port the inspector listens on. */
  port: number
  /** Whether the process pauses until a debugger attaches. */
  break?: boolean
}

/** Debugging and inspection config. */
export type ServiceInspectConfig = number | ServiceInspectPort

/** What the caller gives when creating a service (`Electron.UtilityProcess`). Every field is optional. */
export interface CreateServiceOptions {
  /** The name of the service. */
  serviceName?: string
  /** Whether and how the process is inspected. */
  inspect?: false | ServiceInspectConfig
}

/** The resolved options of a service: every field present. */
export interface CreateServiceConfig extends Required<CreateServiceOptions> {}

/**
 * The options a service starts with.
 *
 * @param serviceName the name of the service
 */
export function createCreateServiceDefaultOptions(
  serviceName: string
): CreateServiceConfig {
  return { serviceName, inspect: false }
}
