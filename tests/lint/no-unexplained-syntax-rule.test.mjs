import { describe, expect, it } from "@jest/globals"

import { noUnexplainedSyntaxRule } from "../../scripts/lint/no-unexplained-syntax-rule.mjs"
import { lintWithRule } from "../helpers/lint/rule-linter.mjs"

/** One option of the rule: `unknown` needs a boundary comment. */
const UnknownOption = {
  selector: "TSUnknownKeyword",
  message: "Write the real type.",
  marker: "unknown-boundary"
}

/** The messages the rule reports for `code` with `UnknownOption`. */
function messagesOf(code) {
  return lintWithRule(noUnexplainedSyntaxRule, code, {
    options: [UnknownOption]
  })
}

describe("noUnexplainedSyntaxRule", () => {
  it("accepts code the selector does not match", () => {
    expect(messagesOf("export const size: number = 1")).toEqual([])
  })

  it("reports a match with the option's message and marker", () => {
    expect(messagesOf("export const payload: unknown = null")).toEqual([
      expect.objectContaining({
        messageId: "unexplained",
        message: expect.stringMatching(
          /^Write the real type\. .*`\/\/ unknown-boundary: <reason>`/
        )
      })
    ])
  })

  it("accepts a match under an exception comment with a reason, on its statement or a declaration around it", () => {
    expect(
      messagesOf(`
// unknown-boundary: the parsed JSON of a file another program writes
export const payload: unknown = null

/**
 * A reader of raw frames.
 * unknown-boundary: frames arrive from the socket before they are parsed
 */
export class FrameReader {
  last: unknown = null
  read(frame: unknown): unknown { return frame }
}
`)
    ).toEqual([])
  })

  it("covers only the statement a marker above the file's first statement stands above", () => {
    expect(
      messagesOf(`
// unknown-boundary: the parsed JSON of a file another program writes
export const payload: unknown = null

export const frame: unknown = null
`).map(({ messageId, line }) => ({ messageId, line }))
    ).toEqual([{ messageId: "unexplained", line: 5 }])
  })

  it("reports an exception comment without a reason, once", () => {
    expect(
      messagesOf(`
// unknown-boundary
export function read(frame: unknown): unknown { return frame }
`).map(({ messageId }) => messageId)
    ).toEqual(["exceptionWithoutReason"])
  })

  it("ignores the marker inside prose", () => {
    expect(
      messagesOf(`
// see the unknown-boundary: comments of this module for the reason
export const payload: unknown = null
`).map(({ messageId }) => messageId)
    ).toEqual(["unexplained"])
  })
})
