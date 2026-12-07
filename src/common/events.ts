import Tracer from "tracer"
import type { AnyData, ServiceExitEvent } from "./types.js"

/** Writes the failures of the handlers. */
const log = Tracer.colorConsole({ level: "info" })

/** The handlers registered for one kind of notification. */
export class HandlerSet<Event> {
  /** The registered handlers. */
  private readonly handlers_ = new Set<(event: Event) => void>()

  /**
   * @param failureMessage what the log says when a handler throws
   */
  constructor(private readonly failureMessage: string) {}

  /**
   * Register a handler.
   *
   * @param handler the handler to call on every notification
   * @returns a function which removes the handler
   */
  add(handler: (event: Event) => void): () => void {
    this.handlers_.add(handler)
    return () => this.remove(handler)
  }

  /**
   * Remove a handler.
   *
   * @param handler the handler registered with `add`
   */
  remove(handler: (event: Event) => void): void {
    this.handlers_.delete(handler)
  }

  /**
   * Call every handler with the event; a handler which throws does not stop
   * the others.
   *
   * @param event what the handlers are told
   */
  dispatch(event: Event): void {
    for (const handler of [...this.handlers_]) {
      try {
        handler(event)
      } catch (err) {
        log.error(this.failureMessage, err)
      }
    }
  }
}

/** Holds the handlers a client registered for events pushed by the `utilityProcess`. */
export class ClientEventHandlers extends HandlerSet<AnyData> {
  /** Creates an empty set. */
  constructor() {
    super("Event handler failed")
  }
}

/** Holds the handlers registered for the exit of a service (`utilityProcess`). */
export class ServiceExitHandlers extends HandlerSet<ServiceExitEvent> {
  /** Creates an empty set. */
  constructor() {
    super("Exit handler failed")
  }
}
