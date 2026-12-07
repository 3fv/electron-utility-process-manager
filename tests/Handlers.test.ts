import { describe, expect, it, jest } from "@jest/globals"
import {
  ClientEventHandlers,
  ServiceExitHandlers
} from "@3fv/electron-utility-process-manager"

/** A handler that throws. */
function throwHandlerFailure(): void {
  throw new Error("handler failure")
}

describe("ClientEventHandlers", () => {
  it("calls every handler with the data", () => {
    const handlers = new ClientEventHandlers(),
      first = jest.fn(),
      second = jest.fn()

    handlers.add(first)
    handlers.add(second)
    handlers.dispatch({ value: 1 })

    expect(first).toHaveBeenCalledWith({ value: 1 })
    expect(second).toHaveBeenCalledWith({ value: 1 })
  })

  it("stops calling a handler removed by function or by its remover", () => {
    const handlers = new ClientEventHandlers(),
      removed = jest.fn(),
      removedByRemover = jest.fn()

    handlers.add(removed)
    handlers.add(removedByRemover)()
    handlers.remove(removed)
    handlers.dispatch("data")

    expect(removed).not.toHaveBeenCalled()
    expect(removedByRemover).not.toHaveBeenCalled()
  })

  it("keeps dispatching when a handler throws", () => {
    const handlers = new ClientEventHandlers(),
      kept = jest.fn()

    handlers.add(throwHandlerFailure)
    handlers.add(kept)
    handlers.dispatch("data")

    expect(kept).toHaveBeenCalledWith("data")
  })
})

describe("ServiceExitHandlers", () => {
  it("calls every handler with the exit and keeps going when one throws", () => {
    const handlers = new ServiceExitHandlers(),
      kept = jest.fn()

    handlers.add(throwHandlerFailure)
    handlers.add(kept)
    handlers.dispatch({ code: 2, expected: false })

    expect(kept).toHaveBeenCalledWith({ code: 2, expected: false })
  })
})
