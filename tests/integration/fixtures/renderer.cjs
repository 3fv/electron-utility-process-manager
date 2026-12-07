/**
 * The renderer of the integration tests: the main process drives it through
 * `globalThis.steps`, each step uses the renderer client of a service.
 */
const /** The promise primitive of the package. */
  { Deferred } = require("@3fv/deferred"),
  /** The renderer side of the package. */
  {
    UPMRendererClientFactory
  } = require("@3fv/electron-utility-process-manager/renderer"),
  /** The renderer's client of the service, set by the `connect` step. */
  state = { client: null, events: [], hanging: null }

/**
 * The parts of an error the main process asserts on.
 *
 * @param err the error a request rejected with
 */
function describeError(err) {
  return {
    name: err.name,
    message: err.message,
    code: err.code,
    details: err.details
  }
}

/**
 * Whether a request rejected, and with what.
 *
 * @param request the request to wait for
 */
async function rejectionOf(request) {
  try {
    await request
    return null
  } catch (err) {
    return describeError(err)
  }
}

/** The steps the main process runs, by name. */
globalThis.steps = {
  /**
   * Connect to a service under the client id `renderer-01`.
   *
   * @param serviceName the service to connect to
   */
  async connect(serviceName) {
    state.client = await UPMRendererClientFactory.createClient(
      serviceName,
      "renderer-01"
    )
    state.client.addEventHandler(event => state.events.push(event))
  },

  /**
   * Send the `echo` request.
   *
   * @param text the text to echo
   */
  echo: text => state.client.executeRequest("echo", text),

  /** Send the failing request and describe the error. */
  fail: () => rejectionOf(state.client.executeRequest("fail")),

  /**
   * Ask the service to push an event, and wait for it.
   *
   * @param data what the event carries
   */
  async pushed(data) {
    await state.client.executeRequest("emit", data)
    await globalThis.steps.waitForEvents(1)
    return state.events.splice(0)
  },

  /**
   * Post an event to the service, and wait for its echo.
   *
   * @param data what the event carries
   */
  async eventToService(data) {
    state.client.sendEvent(data)
    await globalThis.steps.waitForEvents(1)
    return state.events.splice(0)
  },

  /**
   * Wait until the client received some events.
   *
   * @param count how many events to wait for
   */
  async waitForEvents(count) {
    const done = new Deferred(),
      poll = setInterval(() => {
        if (state.events.length >= count) {
          done.resolve()
        }
      }, 10)

    try {
      await done.promise
    } finally {
      clearInterval(poll)
    }
  },

  /** Start a request the service never answers. */
  startHang() {
    state.hanging = rejectionOf(state.client.executeRequest("hang"))
  },

  /** Wait for the request `startHang` started to reject, and describe why. */
  awaitHang: () => state.hanging,

  /** Close the client, then send a request and describe why it rejects. */
  async close() {
    state.client.close()
    return rejectionOf(state.client.executeRequest("echo", "late"))
  }
}
