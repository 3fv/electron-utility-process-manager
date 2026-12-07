import { isDefined } from "@3fv/guard"
import { toMessageError } from "./errors.js"
import {
  type AnyData,
  type AnyRequestMap,
  type MessageRequestMap,
  type MessageRequestNames,
  type MessageRequestParams,
  IPCChannel,
  type Message,
  MessageKind,
  type NodeEnvelope,
  type NodeMessage
} from "./types.js"

/**
 * Wrap a message in the envelope of the service channel.
 *
 * @param payload the message
 */
export function createServiceEnvelope<Payload extends object>(
  payload: Payload
): NodeEnvelope<Payload> {
  return { channel: IPCChannel.UPM_SERVICE_MESSAGE, payload }
}

/**
 * Create the envelope of an event.
 *
 * @param messageId the id of the message
 * @param eventData what the event carries
 */
export function createEventEnvelope(
  messageId: number,
  eventData: AnyData
): NodeEnvelope {
  return createServiceEnvelope({
    messageId,
    eventData,
    kind: MessageKind.EVENT
  })
}

/**
 * Create the envelope of a request.
 *
 * @param type the name of the request
 * @param messageId the id the response is paired by
 * @param args the arguments of the request
 */
export function createRequestEnvelope<
  ReqMap extends MessageRequestMap = AnyRequestMap,
  Type extends MessageRequestNames<ReqMap> = MessageRequestNames<ReqMap>
>(
  type: Type,
  messageId: number,
  args: MessageRequestParams<ReqMap, Type>
): NodeMessage<ReqMap, Type> {
  return createServiceEnvelope<Message<ReqMap, Type>>({
    type,
    messageId,
    args,
    kind: MessageKind.REQUEST
  })
}

/**
 * Create the envelope of the response to a request.
 *
 * @param type the name of the request
 * @param messageId the id of the request
 * @param result the result of the request
 */
export function createResponseEnvelope(
  type: PropertyKey,
  messageId: number,
  result: AnyData
): NodeMessage {
  return createServiceEnvelope({
    type,
    kind: MessageKind.RESPONSE,
    messageId,
    result
  })
}

/**
 * Create the envelope of the response to a request that failed.
 *
 * @param type the name of the request
 * @param messageId the id of the request
 * @param err what the request handler threw
 */
// unknown-boundary: a handler can throw any value
export function createErrorResponseEnvelope(
  type: PropertyKey,
  messageId: number,
  err: unknown
): NodeMessage {
  const errorDetail = toMessageError(err)

  return createServiceEnvelope<Message<AnyRequestMap>>({
    type,
    kind: MessageKind.RESPONSE,
    messageId,
    result: null,
    error: errorDetail.message,
    errorDetail
  })
}

/**
 * The message of an envelope, or the message itself when the peer posted it
 * without an envelope.
 *
 * @param envelopeOrPayload what the peer posted
 */
export function toPayload<ReqMap extends object = AnyRequestMap>(
  envelopeOrPayload: NodeMessage<ReqMap> | Message<ReqMap>
): Message<ReqMap> {
  return isDefined(envelopeOrPayload?.["payload"])
    ? envelopeOrPayload["payload"]
    : (envelopeOrPayload as Message<ReqMap>)
}
