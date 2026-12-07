import {
  type AnyData,
  IPCChannel,
  type Port
} from "@3fv/electron-utility-process-manager"

/** A listener of the DOM style: `addEventListener`. */
type Listener = (event: AnyData) => void

/**
 * Stands in for a DOM `MessagePort`: it listens with `addEventListener` and
 * has `close` and `start`.
 */
export class FakeListenablePort {
  /** The listeners, by event name. */
  readonly listeners = new Map<string, Listener[]>()

  /** What the owner posted. */
  readonly posted = Array<AnyData>()

  /** How many times the owner started the port. */
  startCount = 0

  /**
   * Record a listener.
   *
   * @param event the event name
   * @param listener called on every event of that name
   */
  addEventListener(event: string, listener: Listener): void {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener])
  }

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

  /** Accept the owner's close. */
  close(): void {
    this.emit("close", {})
  }

  /**
   * Call the listeners of an event.
   *
   * @param event the event name
   * @param data the event
   */
  emit(event: string, data: AnyData): void {
    this.listeners.get(event)?.forEach(listener => listener(data))
  }

  /** This fake as a port of the package's own type. */
  // unknown-boundary: the fake stands in for a DOM port and shares no type with it
  asPort(): Port {
    return this as unknown as Port
  }

  /**
   * Deliver a message of the service channel to the owner.
   *
   * @param payload the message
   */
  deliver(payload: AnyData): void {
    this.emit("message", {
      data: { channel: IPCChannel.UPM_SERVICE_MESSAGE, payload }
    })
  }
}
