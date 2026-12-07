import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from "@jest/globals"
import type { ElectronFake } from "../helpers/ElectronFake"

/** The fake `electron` module the module under test is loaded against. */
const mockElectron: ElectronFake =
  require("../helpers/ElectronFake").createElectronFake()

// swc does not hoist `jest.mock`, so the mock is registered before the
// modules under test are required
jest.mock("electron", () => mockElectron.module)

/** The shared part of the package. */
const upm = require("@3fv/electron-utility-process-manager"),
  /** The main-process part of the package. */
  main = require("@3fv/electron-utility-process-manager/main"),
  /** The one manager of the process. */
  manager = main.upmMainServiceManager,
  /** The handler of the renderers' requests for a port, registered on import. */
  onNewClient = mockElectron.ipcHandlers.get(
    upm.IPCChannel.UPM_SERVICE_NEW_CLIENT
  )

beforeEach(() => {
  // THE FAKE PROCESS SPAWNS WITH `setImmediate`
  jest.useFakeTimers({ doNotFake: ["setImmediate"] })
})

afterEach(async () => {
  await manager[Symbol.asyncDispose]()
  jest.useRealTimers()
})

describe("UPMMainServiceManager", () => {
  it("is one instance that listens for the requests of the renderers", () => {
    expect(main.UPMMainServiceManager.get()).toBe(manager)
    expect(onNewClient).toBeInstanceOf(Function)
  })

  it("creates a service once per name and finds it", async () => {
    const service = await manager.createService("svc", __filename, {
      serviceName: "other"
    })

    expect(manager.getService("svc")).toBe(service)
    expect(manager.getService("missing")).toBeNull()
    await expect(manager.createService("svc", __filename)).rejects.toThrow(
      "is already registered"
    )
  })

  it("names the process after the service", async () => {
    await manager.createService("named", __filename)

    expect(
      mockElectron.forkOptions[mockElectron.forkOptions.length - 1]
    ).toMatchObject({ serviceName: "named" })
  })

  it("forgets a service that fails to start", async () => {
    mockElectron.failNextSpawn.value = true

    await expect(manager.createService("failing", __filename)).rejects.toThrow(
      "upon starting"
    )
    expect(manager.getService("failing")).toBeNull()
  })

  it("destroys a service by name, and ignores an unknown one", async () => {
    const service = await manager.createService("svc", __filename)

    await manager.destroyService("svc")
    await manager.destroyService("svc")

    expect(service.isRunning).toBe(false)
    expect(manager.getService("svc")).toBeNull()
  })

  it("destroys every service when it is disposed", async () => {
    const first = await manager.createService("first", __filename),
      second = await manager.createService("second", __filename)

    await manager[Symbol.asyncDispose]()

    expect(first.isRunning).toBe(false)
    expect(second.isRunning).toBe(false)
    expect(manager.getService("first")).toBeNull()
    expect(manager.getService("second")).toBeNull()
  })

  it("creates a main client and a main channel for a service by name or by instance", async () => {
    const service = await manager.createService("svc", __filename),
      client = manager.createMainClient("svc", "client-1"),
      byName = manager.createMainChannel("svc", "client-2"),
      byService = manager.createMainChannel(service, "client-3")

    expect(client.clientId).toBe("client-1")
    expect(byName).toBeDefined()
    expect(byService).toBeDefined()
  })

  it("refuses a client of an unknown service or of a service that is not ready", async () => {
    expect(() => manager.createMainClient("missing", "client-1")).toThrow(
      "no proc found for missing"
    )
    expect(() => manager.createMainChannel("missing", "client-1")).toThrow()

    const service = await manager.createService("svc", __filename)
    service.createMainClient = () => {
      throw new Error("client failed")
    }
    expect(() => manager.createMainClient("svc", "client-1")).toThrow(
      "client failed"
    )
  })

  it("hands the port a renderer asked for to its sender", async () => {
    await manager.createService("svc", __filename)
    const sender = { postMessage: jest.fn() }

    onNewClient({ sender }, "svc", "renderer-1")

    expect(sender.postMessage).toHaveBeenCalledWith(
      upm.IPCChannel.UPM_SERVICE_NEW_CLIENT,
      { serviceName: "svc", clientId: "renderer-1" },
      [expect.anything()]
    )
  })

  it("ignores a request without a sender or for an unknown service", async () => {
    const sender = { postMessage: jest.fn() }

    onNewClient({}, "svc", "renderer-1")
    onNewClient({ sender }, "missing", "renderer-1")

    expect(sender.postMessage).not.toHaveBeenCalled()
  })

  it("survives a port that cannot be created for a renderer", async () => {
    const service = await manager.createService("svc", __filename),
      sender = { postMessage: jest.fn() }

    service.createMessageChannel = () => {
      throw new Error("channel failed")
    }
    onNewClient({ sender }, "svc", "renderer-1")

    expect(sender.postMessage).not.toHaveBeenCalled()
  })
})
