import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from "@jest/globals"
import type { AnyData } from "@3fv/electron-utility-process-manager"
import type { UPMMainService as UPMMainServiceType } from "@3fv/electron-utility-process-manager/main"
import type { ElectronFake } from "../helpers/ElectronFake"
import { FakePort } from "../helpers/FakePort"
import type { FakeUtilityProcess } from "../helpers/FakeUtilityProcess"
import {
  createFailureResponse,
  createPongResponse,
  createPushedEvent,
  wrapInEnvelope
} from "../helpers/responses"

/** The requests of the services under test. */
interface PingRequests {
  /** Answers with the given text. */
  ping(text: string): Promise<string>
}

/** The fake `electron` module the module under test is loaded against. */
const mockElectron: ElectronFake =
  require("../helpers/ElectronFake").createElectronFake()

// swc does not hoist `jest.mock`, so the mock is registered before the
// modules under test are required
jest.mock("electron", () => mockElectron.module)

/** The shared part of the package. */
const upm = require("@3fv/electron-utility-process-manager"),
  /** The main-process part of the package. */
  main = require("@3fv/electron-utility-process-manager/main")

/** A service and the fake utility process it runs on. */
interface NewService {
  /** The service. */
  service: UPMMainServiceType<PingRequests>
  /** The fake process. */
  child: FakeUtilityProcess
}

/** A service on a fake utility process that has spawned. */
async function newService(options?: AnyData): Promise<NewService> {
  const service = new main.UPMMainService("test-service", __filename, options)
  await service.whenReady()
  return {
    service,
    child: mockElectron.processes[mockElectron.processes.length - 1]
  }
}

beforeEach(() => {
  // THE FAKE PROCESS SPAWNS WITH `setImmediate`
  jest.useFakeTimers({ doNotFake: ["setImmediate"] })
})

afterEach(() => {
  jest.useRealTimers()
})

describe("UPMMainService", () => {
  it("resolves a request with the service's result", async () => {
    const { service, child } = await newService(),
      pending = service.executeRequest("ping", "what"),
      { messageId } = child.lastPayload

    child.emit("message", { payload: createPongResponse(messageId) })

    await expect(pending).resolves.toBe("pong")
    expect(child.lastPayload).toMatchObject({
      kind: upm.MessageKind.REQUEST,
      type: "ping",
      args: ["what"]
    })
  })

  it("rejects a request with the handler's error", async () => {
    const { service, child } = await newService(),
      pending = service.executeRequest("ping", "what"),
      { messageId } = child.lastPayload

    child.emit("message", {
      payload: createFailureResponse(messageId, {
        message: "boom",
        code: "E_BOOM"
      })
    })

    await expect(pending).rejects.toMatchObject({
      message: "boom",
      code: "E_BOOM"
    })
  })

  it("rejects the pending requests of the service & of its main clients when the process exits", async () => {
    const { service, child } = await newService(),
      client = service.createMainClient("test-client"),
      onExit = jest.fn(),
      serviceRequest = service.executeRequest("ping", "service"),
      clientRequest = client.executeRequest("ping", "client")

    service.addExitHandler(onExit)
    child.emit("exit", 1)

    await expect(serviceRequest).rejects.toMatchObject({
      code: upm.RequestCancelledCode
    })
    await expect(clientRequest).rejects.toMatchObject({
      code: upm.RequestCancelledCode
    })
    expect(onExit).toHaveBeenCalledWith({ code: 1, expected: false })
    expect(service.isRunning).toBe(false)
  })

  it("dispatches an event pushed by the service, with or without an envelope", async () => {
    const { service, child } = await newService(),
      handler = jest.fn(),
      removed = jest.fn(),
      remove = service.addEventHandler(removed)

    service.addEventHandler(handler)
    remove()
    service.removeEventHandler(removed)
    child.emit("message", { payload: createPushedEvent(0, "one") })
    child.emit("message", createPushedEvent(1, "two"))

    expect(handler.mock.calls).toEqual([["one"], ["two"]])
    expect(removed).not.toHaveBeenCalled()
  })

  it("posts an event to the process or to the given port", async () => {
    const { service, child } = await newService(),
      port = new FakePort()

    service.sendEvent("to the process")
    service.sendEvent("to the port", port)

    expect(child.lastPayload).toMatchObject({
      kind: upm.MessageKind.EVENT,
      eventData: "to the process"
    })
    expect(port.posted).toEqual([
      wrapInEnvelope(createPushedEvent(1, "to the port"))
    ])
  })

  it("passes the inspect option to the process", async () => {
    await newService({ inspect: 9229 })
    await newService({ inspect: { port: 9230, break: true } })
    await newService({ inspect: { port: 9231 } })
    await newService({ inspect: false })

    const [byNumber, withBreak, withoutBreak, none] =
      mockElectron.forkOptions.slice(-4)

    expect(byNumber.execArgv).toEqual(["--inspect=9229"])
    expect(withBreak.execArgv).toEqual(["--inspect-brk=9230"])
    expect(withoutBreak.execArgv).toEqual(["--inspect=9231"])
    expect(none).not.toHaveProperty("execArgv")
    expect(none).toMatchObject({
      serviceName: "test-service",
      env: { IN_CHILD_PROCESS: "true", APP_NAME: "test-app" }
    })
  })

  it("starts the process under the name of the service, whatever the options say", async () => {
    await newService({ serviceName: "renamed" })

    expect(
      mockElectron.forkOptions[mockElectron.forkOptions.length - 1]
    ).toMatchObject({ serviceName: "test-service" })
  })

  it("stops the process once and reports an expected exit", async () => {
    const { service, child } = await newService(),
      onExit = jest.fn(),
      remove = service.addExitHandler(onExit),
      removed = jest.fn()

    service.addExitHandler(removed)
    service.removeExitHandler(removed)
    await service.stop()
    child.emit("exit", 0)
    await service.stop()
    remove()

    expect(onExit.mock.calls).toEqual([
      [{ code: 0, expected: true }],
      [{ code: 0, expected: true }]
    ])
    expect(removed).not.toHaveBeenCalled()
    expect(service.isRunning).toBe(false)
  })

  it("rejects the stop when the process cannot be killed", async () => {
    const { service, child } = await newService()

    child.failKill = true

    await expect(service.stop()).rejects.toThrow("kill failed")
  })

  it("stops through async disposal and rejects the requests it cancels", async () => {
    const { service } = await newService(),
      pending = service.executeRequest("ping", "what")

    await service[Symbol.asyncDispose]()

    await expect(pending).rejects.toMatchObject({
      code: upm.RequestCancelledCode
    })
  })

  it("has nothing to stop before the process spawned or after it failed to", async () => {
    const service = new main.UPMMainService("test-service", __filename)

    await expect(service.stop()).resolves.toBeUndefined()
    await service.whenReady()
    await service.stop()
  })

  it("fails to become ready when the process exits while starting", async () => {
    mockElectron.failNextSpawn.value = true
    const service = new main.UPMMainService("test-service", __filename)

    await expect(service.whenReady()).rejects.toThrow(
      "process exited with code 1 upon starting"
    )
  })

  it("starts although the process exits with code 0 first", async () => {
    const service = new main.UPMMainService("test-service", __filename),
      child = mockElectron.processes[mockElectron.processes.length - 1]

    child.emit("exit", 0)
    child.emit("spawn")

    await expect(service.whenReady()).resolves.toBe(service)
  })

  it("is not running when the process cannot be forked", async () => {
    mockElectron.failFork.value = true
    const service = new main.UPMMainService("test-service", __filename)
    mockElectron.failFork.value = false

    await expect(service.whenReady()).rejects.toThrow("fork failed")
    await expect(service.executeRequest("ping", "what")).rejects.toThrow(
      "The process is not running"
    )
  })

  it("asks for an existing entry file", () => {
    expect(
      () => new main.UPMMainService("test-service", "/no/such/entry-file.js")
    ).toThrow("entry file must be provided")
  })

  it("hands out a port only once the process is ready", () => {
    const service = new main.UPMMainService("test-service", __filename)

    expect(() => service.createMessageChannel("early")).toThrow(
      "is not fulfilled or has an error"
    )
  })

  it("announces a new client to the process with its port", async () => {
    const { service, child } = await newService(),
      port = service.createMessageChannel("client-1")

    expect(port).toBeDefined()
    expect(child.posted[0]).toEqual({
      message: {
        channel: upm.IPCChannel.UPM_SERVICE_NEW_CLIENT,
        payload: { clientId: "client-1" }
      }
    })
    expect(child.transferred[0]).toHaveLength(1)
  })

  it("closes the channel when the process cannot be told about it", async () => {
    const { service, child } = await newService()

    child.failPosts = true

    expect(() => service.createMainClient("client-1")).toThrow("post failed")
  })

  it("closes the main client of a channel with the channel", async () => {
    const { service, child } = await newService(),
      client = service.createMainClient("client-1"),
      pending = client.executeRequest("ping", "what")

    await service.stop()
    child.emit("exit", 0)

    await expect(pending).rejects.toMatchObject({
      code: upm.RequestCancelledCode
    })
  })

  it("serves requests through its service client and ignores a close", async () => {
    const { service, child } = await newService(),
      serviceClient = service.getServiceClient(),
      pending = serviceClient.ping("what")

    service.close()
    await jest.advanceTimersByTimeAsync(0)
    const { messageId } = child.lastPayload

    child.emit("message", { payload: createPongResponse(messageId) })

    await expect(pending).resolves.toBe("pong")
  })
})
