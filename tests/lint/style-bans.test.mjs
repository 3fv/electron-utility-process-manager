import { isDefined } from "@3fv/guard"
import { describe, expect, it } from "@jest/globals"
import { Linter } from "eslint"
import tseslint from "typescript-eslint"

import workspaceConfig from "../../eslint.config.mjs"
import { noUnexplainedSyntaxRule } from "../../scripts/lint/no-unexplained-syntax-rule.mjs"

/** The two rules whose options are the selector bans of `eslint.config.mjs`. */
const BanRuleId = "no-restricted-syntax",
  /** The rule of the bans a site may keep with a reason. */
  ExplainedBanRuleId = "standard/no-unexplained-syntax",
  /** The workspace's options of both rules, as the root configuration sets them. */
  banRules = Object.fromEntries(
    [BanRuleId, ExplainedBanRuleId].map(ruleId => [
      ruleId,
      workspaceConfig.find(({ rules }) => isDefined(rules?.[ruleId])).rules[
        ruleId
      ]
    ])
  )

/** The messages the workspace's selector bans report for `code`. */
function bansIn(code) {
  return new Linter()
    .verify(
      code,
      [
        {
          files: ["**/*.ts"],
          languageOptions: { parser: tseslint.parser },
          // external-value: the ESLint plugin and rule names of the root configuration, which ESLint resolves the rule ids by
          plugins: {
            standard: {
              rules: { "no-unexplained-syntax": noUnexplainedSyntaxRule }
            }
          },
          rules: banRules
        }
      ],
      "sample.ts"
    )
    .map(({ message }) => message)
}

/** Expects one finding per entry of `fragments` for `code`, each holding its fragment. */
function expectBans(code, fragments) {
  expect(bansIn(code)).toEqual(
    fragments.map(fragment => expect.stringContaining(fragment))
  )
}

describe("the selector bans of eslint.config.mjs", () => {
  it("accept the forms STYLE.md prescribes", () => {
    expectBans(
      `
import { defaults } from "lodash"
import { isNil } from "@3fv/guard"
import { getLogger } from "@3fv/logger-proxy"

const log = getLogger(import.meta.url),
  buildPath = "build",
  configFile = "config.yaml",
  TimeoutMs = 15_000

export async function createReader(input: string): Promise<string> {
  if (isNil(input)) {
    return defaults({}, { buildPath, configFile, TimeoutMs }).buildPath
  }
  log.info("reading")
  return await Promise.resolve(input)
}
`,
      []
    )
  })

  it("report else-if chains, unseparated numbers and banned path names", () => {
    expectBans(
      `
declare const count: number
if (count === 0) count.toFixed()
else if (count === 1) count.toString()
export const TimeoutMs = 15000
export const cacheDir = "", logFileName = "", filePath = ""
export const isDirectory = false
`,
      [
        "`else if`",
        "numeric separators",
        "`…Dir`",
        "`…FilePath`",
        "`…FilePath`"
      ]
    )
  })

  it("report promise construction and chains, in code and in serialized code", () => {
    // serialized-code: the sample and the expected messages are test data that name the banned syntax
    expectBans(
      `
declare const work: Promise<void>
export const wait = new Promise<void>(resolve => resolve())
export const chained = work.then(() => 1).catch(() => 2)
export const pageCode = "fetch(url).then(response => response.json())"
// serialized-code: evaluated in a page that has no async wrapper
export const kept = \`new Promise(resolve => resolve(1))\`
`,
      [
        "`new Promise`",
        "`.then` / `.catch`",
        "`.then` / `.catch`",
        "serialized code"
      ]
    )
  })

  it("report raw null guards, typeof undefined and lodash null guards", () => {
    expectBans(
      `
import { isNil } from "lodash"
declare const value: string
export const missing = value == null || value === undefined || null !== value
export const untyped = typeof value === "undefined"
export const zero = value.length !== 0
`,
      ["not from lodash", "raw `null`", "raw `null`", "raw `null`", "`typeof x"]
    )
  })

  it("report loggers that are exported, foreign or not the per-file form", () => {
    expectBans(
      `
import { getLogger } from "./logging.js"
export const log = getLogger(import.meta.url)
const out = getLogger(import.meta.url),
  named = [getLogger("gateway")],
  // logger-form: a logger for a given URL, to test the category derivation
  probe = getLogger("file:///probe.ts")
`,
      [
        "@3fv/logger-proxy",
        "Never export a logger",
        "Never export a logger",
        "A file's logger",
        "A file's logger"
      ]
    )
  })

  it("report the banned name stems on what they name", () => {
    expectBans(
      `
export function makeReader(): void {}
export const buildReader = (): void => {}
export const buildPath = "build"
export const freshReader = 1
export interface Readers { requireReader(): void; buildReader: () => void }
`,
      ["`create*`", "`create*`", "`new*`", "`assert*`", "`create*`"]
    )
  })

  it("report lodash modules, frozen holders, separate consts, untyped references and function-scoped imports", () => {
    expectBans(
      `
import range from "lodash/range"
import * as Lodash from "lodash"
export const Limits = Object.freeze({ max: 1 })
const first = 1
const second = 2
declare const ambient: number
export function read(frame: unknown, extra: any): Promise<unknown> {
  return import("node:fs")
}
`,
      [
        "by name from the package root",
        "by name from the package root",
        "`Object.freeze`",
        "Join this `const`",
        "`unknown`",
        "`any`",
        "`unknown`",
        "`import()`"
      ]
    )
  })

  it("report console use, and keep it where a console-primitive marker gives a reason", () => {
    expectBans(
      `
export const trace = (): void => console.log("x")
// console-primitive: this library writes to the console by design
export const warn = (): void => console.warn("y")
`,
      ["`console`"]
    )
  })

  it("report discarded Either.try, validation loops and a require of src", () => {
    expectBans(
      `
declare const files: Record<string, boolean>
Either.try(() => {})
for (const [, found] of Object.entries(files)) {
  Assert.ok(found)
}
export const mocked = require("../src/reader.js")
`,
      ["discard the `Either`", "`Object.entries`", "No src/"]
    )
  })

  it("no longer ban the application-only forms: node:vm, option-name enums and a registry symbol", () => {
    expectBans(
      `
import Vm from "node:vm"
enum CommandOption { force = "force" }
export const shared = Symbol.for("registry"), context = Vm.createContext({})
export const builder = { [CommandOption.force]: { type: "boolean" } }
`,
      []
    )
  })
})
