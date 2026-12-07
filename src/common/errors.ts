import { isFunction, isNil, isObject } from "@3fv/guard"
import type { AnyData } from "./types.js"

/**
 * The serializable form of an error raised by a request handler in the
 * `utilityProcess`, sent to the client along with the `error` message.
 */
export interface MessageError {
  /** The error's message. */
  message: string
  /** The error's `name` (`TypeError`, a custom class name, ...). */
  name?: string
  /** The error's `code`, when it has one. */
  code?: string | number
  /** The error's `details`, when it has them: they must be structured-cloneable. */
  details?: AnyData
  /** The stack of the error in the `utilityProcess`. */
  stack?: string
}

/** The `name` of a `UPMRequestError` whose original error had none. */
const UPMRequestErrorName = "UPMRequestError"

/**
 * The error a client's `executeRequest(...)` rejects with when the request
 * handler in the `utilityProcess` failed: it carries the `code` and `details`
 * of the original error.
 */
export class UPMRequestError extends Error {
  /** The `code` of the original error. */
  readonly code: string | number

  /** The `details` of the original error. */
  readonly details: AnyData

  /** The stack of the original error in the `utilityProcess`. */
  readonly remoteStack: string

  /**
   * @param error the structured error the `utilityProcess` sent
   */
  constructor(error: MessageError) {
    super(error.message)
    this.name = error.name ?? UPMRequestErrorName
    this.code = error.code
    this.details = error.details
    this.remoteStack = error.stack
  }
}

/** The members of a thrown value that `toMessageError` reads. */
interface ThrownFields extends MessageError {}

/**
 * Convert whatever a request handler threw to its serializable form.
 *
 * @param err the thrown value
 */
// unknown-boundary: a handler can throw any value
export function toMessageError(err: unknown): MessageError {
  const {
    message = String(err),
    name,
    code,
    details,
    stack
  } = (isNil(err) ? {} : err) as ThrownFields

  return isObject(err) && !isFunction(err)
    ? { message, name, code, details, stack }
    : { message }
}

/**
 * Create the error a pending request rejects with.
 *
 * @param errorDetail the structured error of the response
 */
export function toRequestError(errorDetail: MessageError): UPMRequestError {
  return new UPMRequestError(errorDetail)
}

/**
 * The `code` of the error a pending request rejects with when it is cancelled
 * before a response arrived: its client was closed, its port closed, the
 * `utilityProcess` exited or the request timed out.
 */
export const RequestCancelledCode = "UPM_REQUEST_CANCELLED"

/** The `name` of the error a cancelled request rejects with. */
const RequestCancelledName = "UPMRequestCancelledError"

/**
 * Create the error a pending request rejects with when it is cancelled before
 * a response arrived.
 *
 * @param reason why the request was cancelled
 */
export function toCancelledError(reason: string): UPMRequestError {
  return new UPMRequestError({
    message: reason,
    name: RequestCancelledName,
    code: RequestCancelledCode
  })
}
