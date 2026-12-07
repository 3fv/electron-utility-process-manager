import { EventEmitter } from "node:events"
import { describe, expect, it, jest } from "@jest/globals"
import type { AnyData } from "@3fv/electron-utility-process-manager"
import { FakePort } from "../helpers/FakePort"

/** The shared part of the package. */
const upm = require("@3fv/electron-utility-process-manager")

/** A fake parent port: it records what the `utilityProcess` posts. */
interface FakeParentPort extends EventEmitter {
  /** What the `utilityProcess` posted. */
  posted: AnyData[]
}

/** The node process of one test, and the parent port it listens to. */
interface LoadedNodeProcess {
  /** The parent port the `utilityProcess` talks to the main process with. */
  parentPort: FakeParentPort
  /** The `clientId` of the main process. */
  MainClientId: string
  /** The class of the node process. */
  UPMNodeProcess: AnyData
  /** The node process, created on load. */
  upmNodeProcess: AnyData
}

/**
 * Load the node module afresh: it creates its singleton on import, so every
 * test gets its own, listening to a parent port of its own.
 */
function loadNodeProcess(): LoadedNodeProcess {
  const parentPort = Object.assign(new EventEmitter(), {
    posted: Array<AnyData>(),
    postMessage(message: AnyData) {
      this.posted.push(message)
    }
  })
  Object.defineProperty(process, "parentPort", {
    value: parentPort,
    configurable: true
  })

  let loaded: LoadedNodeProcess = null
  jest.isolateModules(() => {
    loaded = {
      parentPort,
      ...require("@3fv/electron-utility-process-manager/node")
    }
  })
  return loaded
}

/**
 * The main process posts a message to the `utilityProcess`.
 *
 * @param loaded the node process under test
 * @param message the posted message
 * @param ports the ports it transfers
 */
function postFromMain(
  loaded: LoadedNodeProcess,
  message: AnyData,
  ports: AnyData[] = []
): void {
  loaded.parentPort.emit("message", { data: message, ports })
}

/**
 * The main process announces a client and its port.
 *
 * @param loaded the node process under test
 * @param clientId the id of the client
 * @param port the port of the client
 */
function announceClient(
  loaded: LoadedNodeProcess,
  clientId: string,
  port: FakePort
): void {
  postFromMain(
    loaded,
    {
      channel: upm.IPCChannel.UPM_SERVICE_NEW_CLIENT,
      payload: { clientId }
    },
    [port]
  )
}

/** Lets the asynchronous handling of a message finish. */
async function flush(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

describe("UPMNodeProcess", () => {
  it("is one instance that listens to the main process", () => {
    const { parentPort, MainClientId, UPMNodeProcess, upmNodeProcess } =
      loadNodeProcess()

    expect(UPMNodeProcess.get()).toBe(upmNodeProcess)
    expect(upmNodeProcess.processPort).toBe(parentPort)
    expect(upmNodeProcess.clientIds).toEqual([MainClientId])
  })

  it("answers a request of the main process with the result of its handler", async () => {
    const loaded = loadNodeProcess(),
      handler = jest.fn(
        async (_type: string, _id: number, text: string) => `${text}!`
      )

    loaded.upmNodeProcess.addRequestHandler("shout", handler)
    postFromMain(loaded, upm.createRequestEnvelope("shout", 7, ["hey"]))
    await flush()

    expect(handler).toHaveBeenCalledWith("shout", 7, "hey")
    expect(loaded.parentPort.posted).toEqual([
      {
        channel: upm.IPCChannel.UPM_SERVICE_MESSAGE,
        payload: {
          type: "shout",
          kind: upm.MessageKind.RESPONSE,
          messageId: 7,
          result: "hey!"
        }
      }
    ])
  })

  it("answers a request whose handler fails with an error", async () => {
    const loaded = loadNodeProcess()

    loaded.upmNodeProcess.addRequestHandler("fail", async () => {
      throw Object.assign(new Error("boom"), { code: "E_BOOM" })
    })
    postFromMain(loaded, upm.createRequestEnvelope("fail", 1, []))
    await flush()

    expect(loaded.parentPort.posted[0].payload).toMatchObject({
      messageId: 1,
      error: "boom",
      errorDetail: { message: "boom", code: "E_BOOM", name: "Error" },
      result: null
    })
  })

  it("answers a request that has no handler with an error", async () => {
    const loaded = loadNodeProcess()

    postFromMain(loaded, upm.createRequestEnvelope("unknown", 2, []))
    await flush()

    expect(loaded.parentPort.posted[0].payload).toMatchObject({
      messageId: 2,
      error: expect.stringContaining("Unknown request handler (unknown)")
    })
  })

  it("offers an event to the handlers until one handles it", async () => {
    const loaded = loadNodeProcess(),
      skipped = jest.fn((..._args: AnyData[]) => false),
      handled = jest.fn(async () => true),
      after = jest.fn(() => true)

    loaded.upmNodeProcess.addEventHandler(skipped)
    loaded.upmNodeProcess.addEventHandler(handled)
    loaded.upmNodeProcess.addEventHandler(after)
    postFromMain(loaded, upm.createEventEnvelope(3, "data"))
    await flush()

    expect(skipped).toHaveBeenCalledWith(
      loaded.MainClientId,
      loaded.parentPort,
      "data"
    )
    expect(handled).toHaveBeenCalledTimes(1)
    expect(after).not.toHaveBeenCalled()
  })

  it("leaves an event that no handler handles", async () => {
    const loaded = loadNodeProcess(),
      skipped = jest.fn(() => false)

    loaded.upmNodeProcess.addEventHandler(skipped)
    postFromMain(loaded, upm.createEventEnvelope(3, "data"))
    await flush()

    expect(skipped).toHaveBeenCalledTimes(1)
  })

  it("survives an event handler that throws", async () => {
    const loaded = loadNodeProcess(),
      failing = jest.fn(() => {
        throw new Error("handler failed")
      }),
      later = jest.fn(() => true)

    loaded.upmNodeProcess.addEventHandler(failing)
    loaded.upmNodeProcess.addEventHandler(later)
    postFromMain(loaded, upm.createEventEnvelope(4, "data"))
    await flush()

    expect(failing).toHaveBeenCalledTimes(1)
    expect(later).not.toHaveBeenCalled()
  })

  it("rejects a message kind it cannot handle and an unknown channel", async () => {
    const loaded = loadNodeProcess()

    postFromMain(loaded, {
      channel: upm.IPCChannel.UPM_SERVICE_MESSAGE,
      payload: { messageId: 5, kind: upm.MessageKind.RESPONSE }
    })
    postFromMain(loaded, { channel: "OTHER", payload: {} })
    await flush()

    expect(loaded.parentPort.posted).toEqual([])
  })

  it("reads a message that arrives in a `message` member", async () => {
    const loaded = loadNodeProcess(),
      handler = jest.fn(async () => "ok")

    loaded.upmNodeProcess.addRequestHandler("wrapped", handler)
    postFromMain(loaded, {
      message: upm.createRequestEnvelope("wrapped", 6, [])
    })
    await flush()

    expect(handler).toHaveBeenCalledTimes(1)
  })

  it("serves a client that announced a port, replaces it when it reconnects and forgets it on close", async () => {
    const loaded = loadNodeProcess(),
      { upmNodeProcess, MainClientId } = loaded,
      first = new FakePort(),
      second = new FakePort()

    upmNodeProcess.addRequestHandler(
      "echo",
      async (_type: string, _id: number, text: string) => text
    )
    announceClient(loaded, "renderer", first)
    expect(upmNodeProcess.clientIds).toEqual([MainClientId, "renderer"])
    expect(first.startCount).toBe(1)

    first.deliver(upm.createRequestEnvelope("echo", 1, ["one"]).payload)
    await flush()
    expect(first.posted[0].payload).toMatchObject({
      messageId: 1,
      result: "one"
    })

    announceClient(loaded, "renderer", second)
    expect(first.closeCount).toBe(1)
    first.emit("close")
    expect(upmNodeProcess.clientIds).toEqual([MainClientId, "renderer"])

    second.emit("message", {
      data: { message: upm.createRequestEnvelope("echo", 2, ["two"]) }
    })
    await flush()
    expect(second.posted[0].payload).toMatchObject({
      messageId: 2,
      result: "two"
    })

    second.emit("close")
    expect(upmNodeProcess.clientIds).toEqual([MainClientId])
  })

  it("accepts only the service channel on a client port", () => {
    const loaded = loadNodeProcess(),
      port = new FakePort()

    announceClient(loaded, "strict", port)

    expect(() =>
      port.emit("message", {
        data: { channel: upm.IPCChannel.UPM_SERVICE_NEW_CLIENT, payload: {} }
      })
    ).toThrow("Only IPCChannel.UPM_SERVICE_MESSAGE are allowed")
  })

  it("survives a message of a client port that carries no message", async () => {
    const loaded = loadNodeProcess(),
      port = new FakePort()

    announceClient(loaded, "broken", port)
    port.emit("message", {
      data: { channel: upm.IPCChannel.UPM_SERVICE_MESSAGE }
    })
    await flush()

    expect(port.posted).toEqual([])
  })

  it("pushes an event to every client, to the given ones or to none", () => {
    const loaded = loadNodeProcess(),
      { upmNodeProcess, MainClientId, parentPort } = loaded,
      port = new FakePort(),
      failing = new FakePort()

    announceClient(loaded, "a", port)
    announceClient(loaded, "b", failing)
    failing.postMessage = () => {
      throw new Error("post failed")
    }

    expect(upmNodeProcess.sendEvent("all")).toEqual([MainClientId, "a"])
    expect(upmNodeProcess.sendEvent("some", "a", "a", "missing", "b")).toEqual([
      "a"
    ])
    expect(port.posted.map(({ payload }) => payload.eventData)).toEqual([
      "all",
      "some"
    ])
    expect(parentPort.posted).toHaveLength(1)
  })
})
