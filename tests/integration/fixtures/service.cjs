/**
 * The `utilityProcess` of the integration tests: it answers the requests the
 * scenarios send, pushes events and can be told to crash.
 */
const /** The promise primitive of the package. */
  { Deferred } = require("@3fv/deferred"),
  /** The node side of the package. */
  { upmNodeProcess } = require("@3fv/electron-utility-process-manager/node"),
  /** The exit code of a service that crashes on request. */
  CrashExitCode = 3

upmNodeProcess.addRequestHandler("echo", async (_type, _id, text) => text)

upmNodeProcess.addRequestHandler("fail", async () => {
  throw Object.assign(new TypeError("handler failed"), {
    code: "E_FIXTURE",
    details: { field: "value" }
  })
})

upmNodeProcess.addRequestHandler("hang", async () => new Deferred().promise)

upmNodeProcess.addRequestHandler("clientIds", async () => [
  ...upmNodeProcess.clientIds
])

upmNodeProcess.addRequestHandler("emit", async (_type, _id, data) => {
  upmNodeProcess.sendEvent({ pushed: data })
  return null
})

upmNodeProcess.addRequestHandler("crash", async () => {
  setImmediate(() => process.exit(CrashExitCode))
  return null
})

upmNodeProcess.addEventHandler((clientId, _port, payload) => {
  upmNodeProcess.sendEvent({ echoed: payload }, clientId)
  return true
})
