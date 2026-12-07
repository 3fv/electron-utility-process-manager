import { EventEmitter } from "node:events"
import type { AnyData, Port } from "@3fv/electron-utility-process-manager"

/**
 * Stands in for an `Electron.UtilityProcess`: records what the service posts
 * and lets a test spawn, answer or exit it.
 */
export class FakeUtilityProcess extends EventEmitter {
  /** What the service posted. */
  readonly posted = Array<AnyData>()

  /** The ports the service transferred, one entry per post. */
  readonly transferred = Array<AnyData[]>()

  /** Whether `postMessage` throws. */
  failPosts = false

  /** Whether `kill` throws. */
  failKill = false

  /**
   * Record a message the service posts.
   *
   * @param message what the service posted
   * @param ports the ports it transferred
   */
  postMessage(message: AnyData, ports: AnyData[] = []): void {
    if (this.failPosts) {
      throw new Error("post failed")
    }
    this.posted.push(message)
    this.transferred.push(ports)
  }

  /** Exit with code 0, as a killed process does. */
  kill(): boolean {
    if (this.failKill) {
      throw new Error("kill failed")
    }
    this.emit("exit", 0)
    return true
  }

  /** This fake as a port of the package's own type. */
  // unknown-boundary: the fake stands in for an Electron utility process and shares no type with it
  asPort(): Port {
    return this as unknown as Port
  }

  /** The message the service posted last. */
  get lastPayload(): AnyData {
    return this.posted[this.posted.length - 1].payload
  }
}
