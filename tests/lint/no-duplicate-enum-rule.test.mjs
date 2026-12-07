import Path from "node:path"

import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals"

import {
  removeSourceTree,
  writeSourceTree
} from "../helpers/lint/source-tree.mjs"
import { messageIdsOf } from "../helpers/lint/rule-linter.mjs"

/** The module of the rule's file scan, which the rule reads the workspace's enums through. */
const SourceFilesModule = "../../scripts/lint/lint-source-files.mjs",
  /** The crafted workspace: the enums the rule compares each other against. */
  Sources = new Map([
    [
      "src/status.ts",
      'export enum Status { READY = "READY", BUSY = "BUSY" }\n'
    ],
    [
      "src/other/status.ts",
      'export enum Status { RUNNING = "RUNNING", STOPPED = "STOPPED" }\n'
    ],
    [
      "src/state.ts",
      'export enum State { OPEN = "OPEN", CLOSED = "CLOSED" }\n'
    ],
    [
      "src/condition.ts",
      'export enum Condition { OPEN = "OPEN", CLOSED = "CLOSED" }\n'
    ],
    [
      "src/phase.ts",
      'export enum Phase { PENDING = "PENDING", ACTIVE = "ACTIVE", DONE = "DONE" }\n'
    ],
    [
      "src/step.ts",
      'export enum Step { PENDING = "PENDING", DONE = "DONE" }\n'
    ],
    [
      "src/single.ts",
      'export enum Single { ONLY = "ONLY" }\nexport enum Lone { ONLY = "ONLY" }\n'
    ],
    [
      "src/unique.ts",
      'export enum Unique { ALPHA = "ALPHA", BETA = "BETA" }\n'
    ],
    [
      "src/ignored.ts",
      '// duplicate-enum:ignore: mirrors the wire format of the protocol\nexport enum Mirror { OPEN = "OPEN", CLOSED = "CLOSED" }\n'
    ],
    [
      "src/bare-ignore.ts",
      "// duplicate-enum:ignore\nexport enum Bare { ALPHA = 1, BETA = 2 }\n"
    ]
  ])

describe("noDuplicateEnumRule", () => {
  let rootDir = "",
    noDuplicateEnumRule = null

  /** The message ids the rule reports for the crafted file `file`. */
  const idsOf = file =>
    messageIdsOf(noDuplicateEnumRule, Sources.get(file), {
      filename: Path.join(rootDir, file),
      cwd: rootDir
    })

  beforeAll(async () => {
    rootDir = writeSourceTree(Sources)

    // deferred-import: the real exports are read before `jest.unstable_mockModule` replaces the module
    const actual = await import(SourceFilesModule)

    jest.unstable_mockModule(SourceFilesModule, () => ({
      ...actual,
      listSourceFiles: () =>
        [...Sources.keys()].map(file => Path.join(rootDir, file))
    }))
    // deferred-import: an ESM mock applies only to imports made after it, so the rule is imported last
    const ruleModule =
      await import("../../scripts/lint/no-duplicate-enum-rule.mjs")

    noDuplicateEnumRule = ruleModule.noDuplicateEnumRule
  })
  afterAll(() => removeSourceTree(rootDir))

  it("accepts an enum no other enum repeats, and a one-member enum", () => {
    expect(idsOf("src/unique.ts")).toEqual([])
    expect(idsOf("src/single.ts")).toEqual([])
  })

  it("reports an enum another file declares under the same name", () => {
    expect(idsOf("src/status.ts")).toEqual(["sameName"])
    expect(idsOf("src/other/status.ts")).toEqual(["sameName"])
  })

  it("reports an enum with the same member values as another under a different name", () => {
    expect(idsOf("src/state.ts")).toEqual(["sameValues"])
  })

  it("reports an enum whose every value is a value of a wider enum, and not the wider enum", () => {
    expect(idsOf("src/step.ts")).toEqual(["partialCopy"])
    expect(idsOf("src/phase.ts")).toEqual([])
  })

  it("accepts a duplicate under `duplicate-enum:ignore` with a reason, and reports the marker without one", () => {
    expect(idsOf("src/ignored.ts")).toEqual([])
    expect(idsOf("src/bare-ignore.ts")).toEqual(["ignoreWithoutReason"])
  })
})
