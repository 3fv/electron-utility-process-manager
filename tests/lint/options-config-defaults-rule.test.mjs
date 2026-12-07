import { describe, expect, it } from "@jest/globals"

import { optionsConfigDefaultsRule } from "../../scripts/lint/options-config-defaults-rule.mjs"
import { messageIdsOf } from "../helpers/lint/rule-linter.mjs"

describe("optionsConfigDefaultsRule", () => {
  it("accepts an options type with its Config and default factory", () => {
    expect(
      messageIdsOf(
        optionsConfigDefaultsRule,
        `
export interface SampleRuleProbeOptions { timeoutMs?: number }
export interface SampleRuleProbeConfig extends Required<SampleRuleProbeOptions> {}
export function createSampleRuleProbeDefaultOptions(): Partial<SampleRuleProbeOptions> {
  return { timeoutMs: 1 }
}
`
      )
    ).toEqual([])
  })

  it("reports an options type without its Config and default factory", () => {
    expect(
      messageIdsOf(
        optionsConfigDefaultsRule,
        "export interface SampleRuleProbeOptions { timeoutMs?: number }"
      )
    ).toEqual(["missingCompanions"])
  })

  it("reports required members, of an interface and of a type alias's literal", () => {
    expect(
      messageIdsOf(
        optionsConfigDefaultsRule,
        `
export interface SampleRuleProbeConfig {}
export function createSampleRuleProbeDefaultOptions() {}
export interface SampleRuleProbeOptions { endpoint: string; timeoutMs?: number }
export type SampleRuleProbeOptions = { retries?: number } & { start(): void }
`
      )
    ).toEqual(["requiredMember", "requiredMember"])
  })

  it("accepts a type that mirrors another shape and says so, and reports the comment without a reason", () => {
    expect(
      messageIdsOf(
        optionsConfigDefaultsRule,
        `
// options-shape: mirrors the browser's AudioWorkletNodeOptions
export interface SampleRuleProbeOptions { numberOfInputs: number }

// options-shape
export interface OtherRuleProbeOptions { numberOfInputs: number }
`
      )
    ).toEqual(["exceptionWithoutReason"])
  })
})
