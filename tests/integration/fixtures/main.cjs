/**
 * The main process of the integration tests. It forks a utility process
 * (`service.cjs`), talks to it from the main process and from a hidden
 * renderer (`renderer.cjs`), and writes what every scenario saw to the file
 * named by `UPM_REPORT_FILE`: the test reads it and asserts on it.
 */
const /** Node's strict assertions. */
  Assert = require("node:assert/strict"),
  /** Node's file system module. */
  Fs = require("node:fs"),
  /** Node's path module. */
  Path = require("node:path"),
  /** Electron's main process API. */
  { app, BrowserWindow } = require("electron"),
  /** The promise primitive of the package. */
  { Deferred } = require("@3fv/deferred"),
  /** The shared part of the package. */
  upm = require("@3fv/electron-utility-process-manager"),
  /** The main-process part of the package. */
  {
    upmMainServiceManager: manager
  } = require("@3fv/electron-utility-process-manager/main"),
  /** The folder of the fixtures: the one this file runs from. */
  fixturesPath = Path.dirname(process.argv[1]),
  /** The module the utility process runs. */
  serviceFile = Path.join(fixturesPath, "service.cjs"),
  /** The page of the hidden renderer. */
  rendererFile = Path.join(fixturesPath, "renderer.html"),
  /** The file the report is written to. */
  reportFile = process.env.UPM_REPORT_FILE,
  /** What each scenario saw: its name, whether it held and why not. */
  report = [],
  /** The exit code the service of the crash scenarios exits with. */
  CrashExitCode = 3

/**
 * Run a scenario and record whether its assertions held.
 *
 * @param name what the scenario shows
 * @param scenario the assertions
 */
async function runScenario(name, scenario) {
  try {
    await scenario()
    report.push({ name, ok: true })
  } catch (err) {
    report.push({ name, ok: false, detail: String(err.stack ?? err) })
  }
}

/**
 * The error a request rejects with.
 *
 * @param request the request to wait for
 */
async function failureOf(request) {
  try {
    await request
    return null
  } catch (err) {
    return err
  }
}

/**
 * Run a step of the renderer and wait for its result.
 *
 * @param window the hidden window
 * @param step the name of the step
 * @param args the arguments of the step
 */
function runStep(window, step, ...args) {
  return window.webContents.executeJavaScript(
    `globalThis.steps.${step}(...${JSON.stringify(args)})`
  )
}

/**
 * Wait until a service exited, and tell how.
 *
 * @param service the service
 */
function nextExit(service) {
  const exited = new Deferred()

  service.addExitHandler(event => exited.resolve(event))
  return exited.promise
}

/**
 * The scenarios of the main process: requests, errors, events, cancellation.
 *
 * @param service the service they talk to
 */
async function runMainClientScenarios(service) {
  const client = service.createMainClient("main-client"),
    events = []

  client.addEventHandler(event => events.push(event))

  await runScenario("main client: request and response", async () => {
    Assert.equal(await client.executeRequest("echo", "hello"), "hello")
  })

  await runScenario(
    "main client: a failing handler rejects the request",
    async () => {
      const err = await failureOf(client.executeRequest("fail"))

      Assert.ok(err instanceof upm.UPMRequestError)
      Assert.equal(err.name, "TypeError")
      Assert.equal(err.message, "handler failed")
      Assert.equal(err.code, "E_FIXTURE")
      Assert.deepEqual(err.details, { field: "value" })
      Assert.match(err.remoteStack, /handler failed/)
    }
  )

  await runScenario(
    "main client: an unknown request is answered with an error",
    async () => {
      const err = await failureOf(client.executeRequest("nothing"))

      Assert.match(err.message, /Unknown request handler \(nothing\)/)
    }
  )

  await runScenario(
    "main client: an event pushed by the service arrives",
    async () => {
      await client.executeRequest("emit", "one")
      await Deferred.delay(100)
      Assert.deepEqual(events.splice(0), [{ pushed: "one" }])
    }
  )

  await runScenario(
    "main client: an event posted to the service is echoed",
    async () => {
      client.sendEvent("two")
      await Deferred.delay(100)
      Assert.deepEqual(events.splice(0), [{ echoed: "two" }])
    }
  )

  await runScenario(
    "main client: a request that gets no answer is cancelled when the client closes",
    async () => {
      const hanging = failureOf(client.executeRequest("hang"))

      client.close()
      const err = await hanging

      Assert.equal(err.code, upm.RequestCancelledCode)
      Assert.equal(
        (await failureOf(client.executeRequest("echo", "late"))).code,
        upm.RequestCancelledCode
      )
    }
  )
}

/**
 * The scenarios of the renderer: the same flows through the renderer client,
 * and the closing of its port.
 *
 * @param service the service they talk to
 * @param window the hidden window
 */
async function runRendererScenarios(service, window) {
  await runStep(window, "connect", service.serviceName)

  await runScenario("renderer client: request and response", async () => {
    Assert.equal(await runStep(window, "echo", "hello"), "hello")
  })

  await runScenario(
    "renderer client: a failing handler rejects the request",
    async () => {
      const err = await runStep(window, "fail")

      Assert.equal(err.name, "TypeError")
      Assert.equal(err.message, "handler failed")
      Assert.equal(err.code, "E_FIXTURE")
      Assert.deepEqual(err.details, { field: "value" })
    }
  )

  await runScenario(
    "renderer client: an event pushed by the service arrives",
    async () => {
      Assert.deepEqual(await runStep(window, "pushed", "one"), [
        { pushed: "one" }
      ])
    }
  )

  await runScenario(
    "renderer client: an event posted to the service is echoed",
    async () => {
      Assert.deepEqual(await runStep(window, "eventToService", "two"), [
        { echoed: "two" }
      ])
    }
  )

  await runScenario(
    "renderer client: the service knows the client until its port closes",
    async () => {
      const main = service.createMainClient("probe"),
        before = await main.executeRequest("clientIds")

      Assert.ok(before.includes("renderer-01"))
      const err = await runStep(window, "close")

      Assert.equal(err.code, upm.RequestCancelledCode)
      await Deferred.delay(200)
      Assert.ok(
        !(await main.executeRequest("clientIds")).includes("renderer-01")
      )
    }
  )
}

/**
 * The scenarios of a service that exits: pending requests are rejected, the
 * exit handlers tell whether the exit was expected.
 *
 * @param window the hidden window
 */
async function runExitScenarios(window) {
  const crashing = await manager.createService("crashing", serviceFile)

  await runStep(window, "connect", "crashing")
  await runScenario(
    "service exit: a crash rejects every pending request and tells the exit handlers",
    async () => {
      const mainClient = crashing.createMainClient("main-client"),
        exited = nextExit(crashing),
        mainHanging = failureOf(mainClient.executeRequest("hang"))

      await runStep(window, "startHang")
      await mainClient.executeRequest("crash")

      Assert.deepEqual(await exited, { code: CrashExitCode, expected: false })
      Assert.equal((await mainHanging).code, upm.RequestCancelledCode)
      Assert.equal(
        (await runStep(window, "awaitHang")).code,
        upm.RequestCancelledCode
      )
      Assert.equal(crashing.isRunning, false)
    }
  )

  const stopping = await manager.createService("stopping", serviceFile)

  await runScenario(
    "service exit: stop() ends the process and the exit is expected",
    async () => {
      const exited = nextExit(stopping)

      await stopping.stop()

      Assert.deepEqual(await exited, { code: 0, expected: true })
      Assert.equal(stopping.isRunning, false)
    }
  )
}

/** Run every scenario, write the report and exit. */
async function main() {
  await app.whenReady()

  const service = await manager.createService("main-service", serviceFile),
    window = new BrowserWindow({
      show: false,
      webPreferences: {
        contextIsolation: false,
        nodeIntegration: true,
        sandbox: false
      }
    })

  await window.loadFile(rendererFile)
  await runMainClientScenarios(service)
  await runRendererScenarios(service, window)
  await runExitScenarios(window)
}

/** Run the scenarios, write the report and exit with code 0. */
async function run() {
  try {
    await main()
  } catch (err) {
    report.push({
      name: "fixture",
      ok: false,
      detail: String(err.stack ?? err)
    })
  } finally {
    Fs.writeFileSync(reportFile, JSON.stringify(report))
    await manager[Symbol.asyncDispose]()
    app.exit(0)
  }
}

void run()
