import { describe, expect, it } from "@jest/globals"
import {
  RequestCancelledCode,
  toCancelledError,
  toMessageError,
  toRequestError,
  UPMRequestError
} from "@3fv/electron-utility-process-manager"

/** An error with a `code` and `details`, as a request handler throws. */
class CodedError extends Error {
  /** The `code` of the error. */
  readonly code = "E_CODED"

  /** The `details` of the error. */
  readonly details = { field: "value" }

  /**
   * @param message the message of the error
   */
  constructor(message: string) {
    super(message)
    this.name = "CodedError"
  }
}

describe("toMessageError", () => {
  it("keeps the message, name, code, details & stack of an error", () => {
    const err = new CodedError("failed"),
      messageError = toMessageError(err)

    expect(messageError).toEqual({
      message: "failed",
      name: "CodedError",
      code: "E_CODED",
      details: { field: "value" },
      stack: err.stack
    })
  })

  it("converts a thrown non-error to its message", () => {
    expect(toMessageError("failed")).toEqual({ message: "failed" })
  })

  it("converts a thrown null or undefined to its text", () => {
    expect(toMessageError(null)).toEqual({ message: "null" })
    expect(toMessageError(undefined)).toEqual({ message: "undefined" })
  })

  it("keeps the members of a thrown plain object", () => {
    expect(toMessageError({ message: "plain", code: 7 })).toEqual({
      message: "plain",
      code: 7,
      name: undefined,
      details: undefined,
      stack: undefined
    })
  })

  it("converts a thrown function to its text", () => {
    const thrown = (): number => 1

    expect(toMessageError(thrown)).toEqual({ message: String(thrown) })
  })
})

describe("toRequestError", () => {
  it("restores the code, details, name & remote stack", () => {
    const messageError = toMessageError(new CodedError("failed")),
      err = toRequestError(messageError)

    expect(err).toBeInstanceOf(UPMRequestError)
    expect(err.message).toBe("failed")
    expect(err.name).toBe("CodedError")
    expect(err.code).toBe("E_CODED")
    expect(err.details).toEqual({ field: "value" })
    expect(err.remoteStack).toBe(messageError.stack)
  })

  it("names an error whose original had no name", () => {
    const err = toRequestError({ message: "failed" })

    expect(err.message).toBe("failed")
    expect(err.name).toBe("UPMRequestError")
    expect(err.code).toBeUndefined()
  })
})

describe("toCancelledError", () => {
  it("rejects with the cancelled code and the reason", () => {
    const err = toCancelledError("closed")

    expect(err).toBeInstanceOf(UPMRequestError)
    expect(err.message).toBe("closed")
    expect(err.name).toBe("UPMRequestCancelledError")
    expect(err.code).toBe(RequestCancelledCode)
  })
})
