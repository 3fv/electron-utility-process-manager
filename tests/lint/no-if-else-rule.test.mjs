import { describe, expect, it } from "@jest/globals"

import { noIfElseRule } from "../../scripts/lint/no-if-else-rule.mjs"
import { messageIdsOf } from "../helpers/lint/rule-linter.mjs"

describe("noIfElseRule", () => {
  it("accepts guards and early returns", () => {
    expect(
      messageIdsOf(
        noIfElseRule,
        `
export function label(count: number): string {
  if (count === 0) {
    return "none"
  }
  return "some"
}
`
      )
    ).toEqual([])
  })

  it("reports an if/else whose arms all return a value, once for the chain", () => {
    expect(
      messageIdsOf(
        noIfElseRule,
        `
export function label(count: number): string {
  if (count === 0) {
    return "none"
  } else if (count === 1) {
    return "one"
  } else {
    return "many"
  }
}
`
      )
    ).toEqual(["valueIfElse"])
  })

  it("reports an if/else whose arms all assign the same variable", () => {
    expect(
      messageIdsOf(
        noIfElseRule,
        `
let label = ""
if (Date.now() > 0) label = "late"
else {
  label = "early"
}
`
      )
    ).toEqual(["valueIfElse"])
  })

  it("reports any other else, unless the if carries a reason", () => {
    expect(
      messageIdsOf(
        noIfElseRule,
        `
declare function start(): void
declare function stop(): void
if (Date.now() > 0) start()
else stop()

// else-branch: both arms end a transaction the caller opened
if (Date.now() > 0) start()
else stop()
`
      )
    ).toEqual(["plainElse"])
  })

  it("reports an exception comment without a reason, and never excepts a value-producing if/else", () => {
    expect(
      messageIdsOf(
        noIfElseRule,
        `
declare function start(): void
declare function stop(): void
// else-branch
if (Date.now() > 0) start()
else stop()

export function label(count: number): string {
  // else-branch: kept as written by the upstream sample
  if (count === 0) return "none"
  else return "some"
}
`
      )
    ).toEqual(["exceptionWithoutReason", "valueIfElse"])
  })
})
