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
  PendingRequests,
  RequestCancelledCode,
  UPMRequestError
} from "@3fv/electron-utility-process-manager"
import { createFailureResponse, createPongResponse } from "./helpers/responses"

/** The reason a request is rejected with when it is removed. */
const RemovedReason = "removed"

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

describe("PendingRequests", () => {
  it("resolves a request with the result of its response", async () => {
    const requests = new PendingRequests(RemovedReason),
      post = jest.fn(),
      request = requests.execute(1, post)

    expect(post).toHaveBeenCalledTimes(1)
    requests.settle(createPongResponse(1))

    await expect(request).resolves.toBe("pong")
    expect(jest.getTimerCount()).toBe(0)
  })

  it("rejects a request with the error of its response", async () => {
    const requests = new PendingRequests(RemovedReason),
      request = requests.execute(1, jest.fn()),
      failure = createFailureResponse(1, { message: "boom", code: "E_BOOM" })

    requests.settle(failure)

    await expect(request).rejects.toBeInstanceOf(UPMRequestError)
    await expect(request).rejects.toHaveProperty("code", "E_BOOM")
    expect(jest.getTimerCount()).toBe(0)
  })

  it("leaves a request pending when its error response has no structured error", async () => {
    const requests = new PendingRequests(RemovedReason),
      request = requests.execute(1, jest.fn())

    requests.settle({ ...createPongResponse(1), error: "boom" })
    jest.advanceTimersByTime(Defaults.RequestTimeout)

    await expect(request).rejects.toMatchObject({
      message: RemovedReason,
      code: RequestCancelledCode
    })
  })

  it("drops a response that answers no request", () => {
    const requests = new PendingRequests(RemovedReason)

    expect(() => requests.settle(createPongResponse(9, "late"))).not.toThrow()
  })

  it("rejects a request that gets no response in time", async () => {
    const requests = new PendingRequests(RemovedReason),
      request = requests.execute(1, jest.fn(), "timed out")

    jest.advanceTimersByTime(Defaults.RequestTimeout)

    await expect(request).rejects.toMatchObject({
      message: "timed out",
      code: RequestCancelledCode
    })
  })

  it("rejects a removed request with the given or the default reason", async () => {
    const requests = new PendingRequests(RemovedReason),
      withReason = requests.execute(1, jest.fn()),
      withDefault = requests.execute(2, jest.fn())

    requests.remove(1, "given")
    requests.remove(2)
    requests.remove(3)

    await expect(withReason).rejects.toMatchObject({ message: "given" })
    await expect(withDefault).rejects.toMatchObject({
      message: RemovedReason
    })
  })

  it("rejects every request when it cancels all", async () => {
    const requests = new PendingRequests(RemovedReason),
      first = requests.execute(1, jest.fn()),
      second = requests.execute(2, jest.fn())

    requests.cancelAll("all gone")

    await expect(first).rejects.toBeInstanceOf(UPMRequestError)
    await expect(second).rejects.toMatchObject({ message: "all gone" })
    requests.cancelAll()
  })

  it("rejects a request whose post throws and forgets it", async () => {
    const requests = new PendingRequests(RemovedReason)

    await expect(
      requests.execute(1, () => {
        throw new Error("post failed")
      })
    ).rejects.toThrow("post failed")
    expect(jest.getTimerCount()).toBe(0)
  })
})
