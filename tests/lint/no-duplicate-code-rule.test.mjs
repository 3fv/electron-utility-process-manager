import Fs from "node:fs"
import OS from "node:os"
import Path from "node:path"

import { afterAll, beforeAll, describe, expect, it } from "@jest/globals"
import { Linter } from "eslint"
import tseslint from "typescript-eslint"

import { createNoDuplicateCodeRule } from "../../scripts/lint/no-duplicate-code-rule.mjs"

/** The directory of the crafted tree's sources, which the rule scans. */
const SourceSubpath = "src",
  /**
   * Scanned directories the crafted tree does not have: every scanned
   * directory is optional, and the rule skips a missing one.
   */
  MissingSubpaths = ["examples", "benchmarks"],
  /** The rule's name in the linter configuration of these tests. */
  RuleId = "local/no-duplicate-code",
  /** The message id of a duplicated block. */
  DuplicatedMessageId = "duplicated",
  /** The message id of an ignore comment without a reason. */
  IgnoreWithoutReasonMessageId = "ignoreWithoutReason",
  /** The prefix of the temporary directory the crafted tree is written in. */
  TemporaryPrefix = "no-duplicate-code-",
  /** A function of nine code lines; `subject` and `minLength` are its only literals. */
  summaryFunction = (name, subject, minLength) => `
export function ${name}(entries: string[], limit: number): string {
  const kept = entries.filter(entry => entry.length > ${minLength})
  const trimmed = kept.map(entry => entry.trim())
  const joined = trimmed.slice(0, limit).join(", ")
  if (joined.length === 0) {
    throw new Error("the ${subject} is empty")
  }
  return "${subject}: " + joined.toUpperCase()
}
`,
  /** A table of ten rows of one shape; `scale` sets every value. */
  limitsTable = (name, scale) => `
export const ${name} = {
${Array.from({ length: 10 }, (_, row) => `  limit${row}: ${(row + 1) * scale}`).join(",\n")}
}
`,
  /** A function of five code lines that differs from its copies in names only. */
  totalFunction = (name, item) => `
export function ${name}(${item}s: number[]): number {
  const positive = ${item}s.filter(${item} => ${item} > 0 && Number.isFinite(${item}))
  const scaled = positive.map(${item} => Math.round(${item} * 10) / 10)
  return scaled.reduce((sum, ${item}) => sum + ${item}, 0)
}
`,
  /** A table of ten rows keyed by the members of an enum; `prefix` names the members. */
  channelTable = (name, prefix) => `
import { Channel, invoke } from "./channels"

export const ${name} = {
${Array.from({ length: 10 }, (_, row) => `  [Channel.${prefix}_${row}]: invoke(Channel.${prefix}_${row}, "request")`).join(",\n")}
}
`,
  /** The crafted sources, by file name. */
  Sources = new Map([
    ["journalChannels.ts", channelTable("JournalChannels", "journal")],
    ["taskChannels.ts", channelTable("TaskChannels", "task")],
    ["journalSummary.ts", summaryFunction("journalSummary", "journal", 3)],
    ["taskSummary.ts", summaryFunction("taskSummary", "task list", 5)],
    ["journalLimits.ts", limitsTable("JournalLimits", 10)],
    ["taskLimits.ts", limitsTable("TaskLimits", 7)],
    ["priceTotal.ts", totalFunction("priceTotal", "price")],
    ["weightTotal.ts", totalFunction("weightTotal", "weight")],
    ["scoreTotal.ts", totalFunction("scoreTotal", "score")],
    [
      "ignoredWithoutReason.ts",
      `
// jscpd:ignore-start
export const Kept = 1
// jscpd:ignore-end
`
    ],
    [
      "ignoredWithReason.ts",
      `
// jscpd:ignore-start: mirrors the vendor's sample verbatim
export const Mirrored = 1
// jscpd:ignore-end
`
    ]
  ])

describe("createNoDuplicateCodeRule", () => {
  let rootDir, linter, config

  /** The rule's messages for one crafted source file. */
  const lint = file =>
    linter.verify(Sources.get(file), config, {
      filename: Path.join(rootDir, SourceSubpath, file)
    })

  beforeAll(() => {
    rootDir = Fs.realpathSync(
      Fs.mkdtempSync(Path.join(OS.tmpdir(), TemporaryPrefix))
    )
    Fs.mkdirSync(Path.join(rootDir, SourceSubpath))
    Sources.forEach((text, file) =>
      Fs.writeFileSync(Path.join(rootDir, SourceSubpath, file), text)
    )
    linter = new Linter({ cwd: rootDir })
    config = [
      {
        files: ["**/*.ts"],
        languageOptions: { parser: tseslint.parser },
        plugins: {
          local: {
            // external-value: the rule's name in `RuleId`, which ESLint resolves the rule by
            rules: {
              "no-duplicate-code": createNoDuplicateCodeRule({
                rootDir,
                scanSubpaths: [SourceSubpath, ...MissingSubpaths],
                reportPath: Path.join(rootDir, "report")
              })
            }
          }
        },
        rules: { [RuleId]: "error" }
      }
    ]
  })

  afterAll(() => Fs.rmSync(rootDir, { recursive: true, force: true }))

  it("reports two functions that differ only in literals, on each one's lines", () => {
    expect(lint("journalSummary.ts")).toMatchObject([
      { ruleId: RuleId, messageId: DuplicatedMessageId, line: 2, endLine: 10 }
    ])
    expect(lint("taskSummary.ts")).toMatchObject([
      { ruleId: RuleId, messageId: DuplicatedMessageId, line: 2, endLine: 10 }
    ])
  })

  it("leaves two data tables of one shape with different values alone", () => {
    expect(lint("journalLimits.ts")).toEqual([])
    expect(lint("taskLimits.ts")).toEqual([])
  })

  it("leaves two tables keyed by different enum members alone", () => {
    expect(lint("journalChannels.ts")).toEqual([])
  })

  it("reports a block of five code lines that is in three places", () => {
    expect(
      ["priceTotal.ts", "weightTotal.ts", "scoreTotal.ts"].map(file =>
        lint(file).map(({ messageId }) => messageId)
      )
    ).toEqual(Array(3).fill([DuplicatedMessageId]))
  })

  it("reports an ignore comment that states no reason, and accepts one that does", () => {
    expect(lint("ignoredWithoutReason.ts")).toMatchObject([
      { ruleId: RuleId, messageId: IgnoreWithoutReasonMessageId, line: 2 }
    ])
    expect(lint("ignoredWithReason.ts")).toEqual([])
  })
})
