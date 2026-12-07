import { describe, expect, it } from "@jest/globals"

import { racedTimerClearedRule } from "../../scripts/lint/raced-timer-cleared-rule.mjs"
import { messageIdsOf } from "../helpers/lint/rule-linter.mjs"

/** A function that races `work` against a timer; `settle` is how the race ends. */
const racingFunction = settle => `
export async function withinBudget(work: Promise<void>): Promise<void> {
  let timer: NodeJS.Timeout = null
  const timedOut = Deferred.useCallback<void>(deferred => {
    timer = setTimeout(() => deferred.resolve(), 100)
  }).promise

  ${settle}
}
`

describe("racedTimerClearedRule", () => {
  it("accepts a raced timer cleared in .finally() or in a finally block", () => {
    expect([
      ...messageIdsOf(
        racedTimerClearedRule,
        racingFunction(
          "await Promise.race([work, timedOut]).finally(() => clearTimeout(timer))"
        )
      ),
      ...messageIdsOf(
        racedTimerClearedRule,
        racingFunction(
          "try { await Promise.race([work, timedOut]) } finally { clearTimeout(timer) }"
        )
      )
    ]).toEqual([])
  })

  it("reports a raced timer no finally clears", () => {
    expect([
      ...messageIdsOf(
        racedTimerClearedRule,
        racingFunction("await Promise.race([work, timedOut])")
      ),
      ...messageIdsOf(
        racedTimerClearedRule,
        racingFunction(
          "await Promise.race([work, timedOut])\n  clearTimeout(timer)"
        )
      )
    ]).toEqual(["timerNotCleared", "timerNotCleared"])
  })

  it("accepts a race without a timer", () => {
    expect(
      messageIdsOf(
        racedTimerClearedRule,
        `
export function first(left: Promise<void>, right: Promise<void>): Promise<void> {
  return Promise.race([left, right])
}
`
      )
    ).toEqual([])
  })
})
