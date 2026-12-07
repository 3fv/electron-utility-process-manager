import { EventEmitter } from "node:events"
import {
  type AnyData,
  IPCChannel,
  type Port
} from "@3fv/electron-utility-process-manager"

/**
 * Stands in for an `Electron.MessagePortMain`: records what its owner posts and
 * lets a test deliver a message to it.
 */
export class FakePort extends EventEmitter {
  /** What the owner posted. */
  readonly posted = Array<AnyData>()

  /** How many times the owner closed the port. */
  closeCount = 0

  /** How many times the owner started the port. */
  startCount = 0

  /**
   * Record a message the owner posts.
   *
   * @param message what the owner posted
   */
  postMessage(message: AnyData): void {
    this.posted.push(message)
  }

  /** Record that the owner started the port. */
  start(): void {
    this.startCount++
  }

  /** Record that the owner closed the port. */
  close(): void {
    this.closeCount++
  }

  /**
   * Deliver a message of the service channel to the owner, in an envelope of a
   * message event.
   *
   * @param payload the message
   */
  deliver(payload: AnyData): void {
    this.emit("message", {
      data: { channel: IPCChannel.UPM_SERVICE_MESSAGE, payload }
    })
  }

  /** This fake as a port of the package's own type. */
  // unknown-boundary: the fake stands in for an Electron port and shares no type with it
  asPort(): Port {
    return this as unknown as Port
  }
}
