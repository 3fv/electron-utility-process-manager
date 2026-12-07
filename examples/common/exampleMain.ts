import { app, BrowserWindow, ipcMain } from "electron"
import { Deferred } from "@3fv/deferred"
import { Future } from "@3fv/prelude-ts"
import {
  createEventEnvelope,
  isMessagePort,
  type MessagePortClient,
  type MessageRequestMap
} from "@3fv/electron-utility-process-manager"
import { upmMainServiceManager } from "@3fv/electron-utility-process-manager/main"
import Path from "path"
import Tracer from "tracer"
import { RendererDoneChannel } from "./exampleChannels"

/** The command line flag that makes the example exit once it ran. */
const SmokeFlag = "--smoke",
  /** How long a smoke run waits for the renderer, in milliseconds. */
  SmokeTimeoutMs = 30_000,
  /** Writes what the example does. */
  log = Tracer.colorConsole()

/** What an example does with its service. */
export interface ExampleConfig<ReqMap extends MessageRequestMap> {
  /** The name of the example and of its service. */
  name: string
  /**
   * Sends the requests the example makes from the main process.
   *
   * @param client a client of the service in the main process
   */
  exercise(client: MessagePortClient<ReqMap>): Promise<void>
}

/**
 * Resolves when the renderer reported that its request was answered; rejects
 * when it does not within `SmokeTimeoutMs`.
 */
async function waitForRenderer(): Promise<void> {
  const done = new Deferred<void>(),
    timer = setTimeout(
      () =>
        done.reject(
          new Error(`The renderer did not answer within ${SmokeTimeoutMs} ms`)
        ),
      SmokeTimeoutMs
    )

  ipcMain.once(RendererDoneChannel, () => done.resolve())
  try {
    await done.promise
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Open the window of the example's renderer.
 *
 * > Note: this can be done via a preload script, but for the sake of
 * > simplicity the example disables all security here.
 *
 * @param name the name of the example
 * @param smoke whether the window stays hidden
 */
async function createWindow(name: string, smoke: boolean): Promise<void> {
  const mainWindow = new BrowserWindow({
      width: 1000,
      height: 1000,
      show: !smoke,
      webPreferences: {
        contextIsolation: false,
        nodeIntegration: true,
        sandbox: false,
        devTools: true
      }
    }),
    htmlFile = Path.resolve(
      __dirname,
      "..",
      "..",
      "..",
      "examples",
      name,
      `${name}Renderer.html`
    )

  if (!smoke) {
    mainWindow.webContents.openDevTools({ mode: "right" })
  }
  await mainWindow.loadFile(htmlFile)
}

/**
 * Start the example's service, talk to it from the main process, then open
 * the renderer. With `--smoke` the example exits with code 0 once the renderer
 * got its answer, and with code 1 when anything fails.
 *
 * @param config what the example does
 */
async function start<ReqMap extends MessageRequestMap>(
  config: ExampleConfig<ReqMap>
): Promise<void> {
  const { name } = config,
    smoke = process.argv.includes(SmokeFlag),
    service = await upmMainServiceManager.createService<ReqMap>(
      name,
      Path.join(__dirname, "exampleNode.js")
    )

  log.info("UPM service ready")
  service.addEventHandler(data =>
    log.info("Event pushed by the service to main", data)
  )
  service.sendEvent("test123")

  const clientPort = upmMainServiceManager.createMainChannel<ReqMap>(
    name,
    "main-channel-01"
  )

  log.info("Start the client port")
  if (isMessagePort(clientPort)) {
    clientPort.start()
  }

  log.info("Post a message directly")
  clientPort.postMessage(createEventEnvelope(-1, { test: "test456" }))

  log.info("Send event via the UPMMainService wrapper")
  service.sendEvent({ test: "test789" }, clientPort)

  log.info(`Creating port client`)
  const client = upmMainServiceManager.createMainClient<ReqMap>(
    name,
    "main-client-01"
  )

  client.addEventHandler(data =>
    log.info("Event pushed by the service to main-client-01", data)
  )
  await config.exercise(client)

  log.info(`Create the window/renderer`)
  const rendererDone = smoke ? waitForRenderer() : Promise.resolve()

  await createWindow(name, smoke)
  await rendererDone
  if (smoke) {
    await upmMainServiceManager[Symbol.asyncDispose]()
    app.exit(0)
  }
}

/**
 * Run an example application: the main process side.
 *
 * @param config what the example does
 */
export function runMainExample<ReqMap extends MessageRequestMap>(
  config: ExampleConfig<ReqMap>
): void {
  Future.of(app.whenReady())
    .flatMap(() => Future.of(start(config)))
    .onFailure(err => {
      log.error(`The example failed: ${err.message}`, err)
      app.exit(1)
    })

  // Quit when all windows are closed, except on macOS. There, it's common
  // for applications and their menu bar to stay active until the user quits
  // explicitly with Cmd + Q.
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit()
    }
  })
}
