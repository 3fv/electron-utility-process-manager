import {
  type AnyData,
  type MessageError,
  IPCChannel,
  MessageKind
} from "@3fv/electron-utility-process-manager"

/**
 * The response of the service to the request `ping`.
 *
 * @param messageId the id of the request
 * @param result the result the response carries
 */
export function createPongResponse(
  messageId: number,
  result: AnyData = "pong"
): AnyData {
  return { messageId, kind: MessageKind.RESPONSE, type: "ping", result }
}

/**
 * The response of the service to the request `ping` when the handler failed.
 *
 * @param messageId the id of the request
 * @param errorDetail the structured error the response carries
 */
export function createFailureResponse(
  messageId: number,
  errorDetail: MessageError
): AnyData {
  return {
    messageId,
    kind: MessageKind.RESPONSE,
    type: "ping",
    error: errorDetail.message,
    errorDetail
  }
}

/**
 * An event the service pushes.
 *
 * @param messageId the id of the message
 * @param eventData what the event carries
 */
export function createPushedEvent(
  messageId: number,
  eventData: AnyData
): AnyData {
  return { messageId, kind: MessageKind.EVENT, eventData }
}

/**
 * A message in the envelope of the service channel.
 *
 * @param payload the message
 */
export function wrapInEnvelope(payload: AnyData): AnyData {
  return { channel: IPCChannel.UPM_SERVICE_MESSAGE, payload }
}
