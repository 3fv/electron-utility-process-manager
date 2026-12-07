import { Deferred } from "@3fv/deferred"
import { match, P } from "ts-pattern"
import Tracer from "tracer"
import { toCancelledError, toRequestError } from "./errors.js"
import { Defaults, type Message, type PendingRequestMessage } from "./types.js"

/** Writes what happens to the requests. */
const log = Tracer.colorConsole({ level: "info" })

/**
 * The requests sent to a peer that wait for their response. Each is settled by
 * its response, or rejected with a cancelled error when it times out or is
 * removed first.
 */
export class PendingRequests {
  /** The waiting requests, by `messageId`. */
  private readonly requests_ = new Map<number, PendingRequestMessage>()

  /**
   * @param removedReason why a request is rejected when it is removed
   *   without a reason of its own
   */
  constructor(private readonly removedReason: string) {}

  /**
   * Remove a request. One that has no response yet is rejected.
   *
   * @param messageId the id of the request
   * @param reason why the request is rejected, `removedReason` by default
   */
  remove(messageId: number, reason: string = this.removedReason): void {
    const pending = this.requests_.get(messageId)
    if (!pending) {
      return
    }
    clearTimeout(pending.timeoutId)
    if (!pending.deferred.isSettled()) {
      pending.deferred.reject(toCancelledError(reason))
    }
    this.requests_.delete(messageId)
  }

  /**
   * Reject every request.
   *
   * @param reason why the requests are rejected, `removedReason` by default
   */
  cancelAll(reason: string = this.removedReason): void {
    for (const messageId of [...this.requests_.keys()]) {
      this.remove(messageId, reason)
    }
  }

  /**
   * Register a request and wait for its response.
   *
   * @param messageId the id the response is paired by
   * @param post sends the request to the peer, once it is registered
   * @param timeoutReason why the request is rejected when no response
   *   arrives in time, `removedReason` by default
   * @returns the result of the response
   */
  async execute<R>(
    messageId: number,
    post: () => void,
    timeoutReason: string = this.removedReason
  ): Promise<R> {
    const deferred = new Deferred<R>(),
      timeoutId = setTimeout(
        () => this.remove(messageId, timeoutReason),
        Defaults.RequestTimeout
      )

    this.requests_.set(messageId, { deferred, messageId, timeoutId })
    try {
      post()
    } catch (err) {
      // NOTHING WAITS FOR THE RESPONSE OF A REQUEST THAT WAS NOT SENT
      clearTimeout(timeoutId)
      this.requests_.delete(messageId)
      throw err
    }

    try {
      const result = await deferred.promise
      log.debug(`Completed utility request (messageId=${messageId})`)
      return result
    } catch (err) {
      log.error(`Failed utility request (messageId=${messageId})`, err)
      throw err
    }
  }

  /**
   * Settle the request a response answers; a response that answers no request
   * is dropped.
   *
   * @param response the response of the peer
   */
  settle(response: Message): void {
    const { messageId, result, error, errorDetail } = response

    try {
      const pending = this.requests_.get(messageId)
      if (!pending) {
        log.debug(`Unable to find pending record ${messageId}`)
        return
      }

      // SETTLE FIRST, `remove` REJECTS AN UNSETTLED REQUEST
      match(error)
        .with(P.string.minLength(1), message => {
          log.error(message)
          pending.deferred.reject(toRequestError(errorDetail))
        })
        .otherwise(() => pending.deferred.resolve(result))
      this.remove(messageId)
    } catch (err) {
      log.error(`Failed to handle message`, err)
    }
  }
}
