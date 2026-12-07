import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from "@jest/globals"
import {
  Defaults,
  MessageKind,
  MessagePortClient,
  RequestCancelledCode,
  UPMRequestError
} from "@3fv/electron-utility-process-manager"
import {
  createFailureResponse,
  createPongResponse,
  createPushedEvent
} from "./helpers/responses"
import { FakeListenablePort } from "./helpers/FakeListenablePort"
import { FakePort } from "./helpers/FakePort"
import { FakeUtilityProcess } from "./helpers/FakeUtilityProcess"

/** The requests of the clients under test. */
interface PingRequests {
  /** Answers with the given text. */
  ping(text: string): Promise<string>
}

/** A client on a fake port, and the port. */
function newClient() {
  const port = new FakePort(),
    client = new MessagePortClient<PingRequests>("test-client", port.asPort())

  return { port, client }
}

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

describe("MessagePortClient", () => {
  it("dispatches an event pushed by the utility process to every handler", () => {
    const { port, client } = newClient(),
      handler1 = jest.fn(),
      handler2 = jest.fn()

    client.addEventHandler(handler1)
    client.addEventHandler(handler2)
    port.deliver({
      messageId: 0,
      kind: MessageKind.EVENT,
      eventData: { value: 1 }
    })

    expect(handler1).toHaveBeenCalledTimes(1)
    expect(handler1).toHaveBeenCalledWith({ value: 1 })
    expect(handler2).toHaveBeenCalledWith({ value: 1 })
  })

  it("stops calling a removed handler", () => {
    const { port, client } = newClient(),
      removed = jest.fn(),
      removedByHandle = jest.fn(),
      kept = jest.fn(),
      remove = client.addEventHandler(removedByHandle)

    client.addEventHandler(removed)
    client.addEventHandler(kept)
    client.removeEventHandler(removed)
    remove()
    port.deliver(createPushedEvent(0, "data"))

    expect(removed).not.toHaveBeenCalled()
    expect(removedByHandle).not.toHaveBeenCalled()
    expect(kept).toHaveBeenCalledTimes(1)
  })

  it("keeps dispatching when a handler throws", () => {
    const { port, client } = newClient(),
      kept = jest.fn()

    client.addEventHandler(() => {
      throw new Error("handler failure")
    })
    client.addEventHandler(kept)
    port.deliver(createPushedEvent(0, "data"))

    expect(kept).toHaveBeenCalledTimes(1)
  })

  it("does not settle a pending request with an event of the same messageId", async () => {
    const { port, client } = newClient(),
      handler = jest.fn(),
      pending = client.executeRequest("ping", "what"),
      { messageId } = port.posted[0].payload

    client.addEventHandler(handler)
    port.deliver(createPushedEvent(messageId, "pushed"))
    port.deliver(createPongResponse(messageId))

    await expect(pending).resolves.toBe("pong")
    expect(handler).toHaveBeenCalledWith("pushed")
  })

  it("rejects with the handler's error & forgets the request", async () => {
    const { port, client } = newClient(),
      pending = client.executeRequest("ping", "what"),
      { messageId } = port.posted[0].payload

    port.deliver(
      createFailureResponse(messageId, { message: "boom", code: "E_BOOM" })
    )

    await expect(pending).rejects.toMatchObject({
      message: "boom",
      code: "E_BOOM"
    })
    expect(jest.getTimerCount()).toBe(0)
  })

  it("rejects every pending request when the port closes", async () => {
    const { port, client } = newClient(),
      first = client.executeRequest("ping", "one"),
      second = client.executeRequest("ping", "two")

    port.emit("close")
    port.emit("close")

    await expect(first).rejects.toBeInstanceOf(UPMRequestError)
    await expect(second).rejects.toMatchObject({ code: RequestCancelledCode })
    await expect(client.executeRequest("ping", "late")).rejects.toMatchObject({
      code: RequestCancelledCode
    })
  })

  it("rejects pending & later requests once closed, and closes the port once", async () => {
    const { port, client } = newClient(),
      pending = client.executeRequest("ping", "what")

    client.close()
    client.close()

    await expect(pending).rejects.toMatchObject({ code: RequestCancelledCode })
    await expect(client.executeRequest("ping", "late")).rejects.toMatchObject({
      code: RequestCancelledCode
    })
    expect(port.closeCount).toBe(1)
    expect(port.posted).toHaveLength(1)
  })

  it("rejects a request that gets no response in time", async () => {
    const { client } = newClient(),
      pending = client.executeRequest("ping", "what")

    jest.advanceTimersByTime(Defaults.RequestTimeout)

    await expect(pending).rejects.toMatchObject({
      message: "The request (ping) timed out",
      code: RequestCancelledCode
    })
  })

  it("posts requests and events with increasing ids", async () => {
    const { port, client } = newClient()

    client.sendEvent({ hello: "main" })
    const pending = client.executeRequest("ping", "what")

    expect(port.posted.map(({ payload }) => payload.messageId)).toEqual([0, 1])
    expect(port.posted[0].payload).toMatchObject({
      kind: MessageKind.EVENT,
      eventData: { hello: "main" }
    })
    expect(port.posted[1].payload).toMatchObject({
      kind: MessageKind.REQUEST,
      type: "ping",
      args: ["what"]
    })
    client.close()
    await expect(pending).rejects.toMatchObject({ code: RequestCancelledCode })
  })

  it("starts its port and is ready at once", async () => {
    const { port, client } = newClient()

    expect(port.startCount).toBe(1)
    expect(client.clientId).toBe("test-client")
    await expect(client.whenReady()).resolves.toBe(client)
  })

  it("answers a request through its service client", async () => {
    const { port, client } = newClient(),
      service = client.getServiceClient(),
      pending = service.ping("what")

    await Promise.resolve()
    const { messageId } = port.posted[0].payload

    port.deliver(createPongResponse(messageId))

    await expect(pending).resolves.toBe("pong")
    expect(Reflect.get(service, "then")).toBeUndefined()
  })

  it("reads a message that arrives without an envelope", async () => {
    const { port, client } = newClient(),
      pending = client.executeRequest("ping", "what"),
      { messageId } = port.posted[0].payload

    port.emit("message", {
      messageId,
      kind: MessageKind.RESPONSE,
      type: "ping",
      result: "pong"
    })

    await expect(pending).resolves.toBe("pong")
  })

  it("listens to a utility process for its exit", async () => {
    const child = new FakeUtilityProcess(),
      client = new MessagePortClient<PingRequests>("utility", child.asPort()),
      pending = client.executeRequest("ping", "what")

    child.emit("exit", 1)

    await expect(pending).rejects.toMatchObject({ code: RequestCancelledCode })
    client.close()
    expect(child.posted).toHaveLength(1)
  })

  it("listens to a DOM style port with addEventListener", async () => {
    const port = new FakeListenablePort(),
      client = new MessagePortClient<PingRequests>("dom", port.asPort()),
      pending = client.executeRequest("ping", "what"),
      { messageId } = port.posted[0].payload

    port.deliver(createPongResponse(messageId))
    await expect(pending).resolves.toBe("pong")
    expect(port.startCount).toBe(1)

    client.close()
    client.close()
  })

  it("refuses a value that is no port", () => {
    expect(() => new MessagePortClient<PingRequests>("none", null)).toThrow(
      "Invalid port"
    )
  })
})
