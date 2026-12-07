import { describe, expect, it } from "@jest/globals"

import { barrelExportsRule } from "../../scripts/lint/barrel-exports-rule.mjs"
import { useSourceTree } from "../helpers/lint/source-tree.mjs"

/** A module of the crafted package. */
const ModuleSource = "export const Size = 1\n",
  /** A barrel of export-all lines. */
  BarrelSource = 'export * from "./frames.js"\n',
  /** The crafted package: one directory with a barrel, one without. */
  Sources = new Map([
    ["src/index.ts", BarrelSource],
    ["src/frames.ts", ModuleSource],
    ["src/codec/decoder.ts", ModuleSource],
    ["src/codec/encoder.ts", ModuleSource],
    ["tests/frames.test.ts", ModuleSource]
  ])

describe("barrelExportsRule", () => {
  const treeIdsOf = useSourceTree(Sources)

  /** The message ids the rule reports for `code` as the file `file` of the tree. */
  function idsOf(file, code) {
    return treeIdsOf(barrelExportsRule, file, code)
  }

  it("accepts a directory with a barrel of export-all lines, and files outside src", () => {
    expect([
      ...idsOf("src/index.ts"),
      ...idsOf("src/frames.ts"),
      ...idsOf("tests/frames.test.ts")
    ]).toEqual([])
  })

  it("reports a source directory without a barrel, in its first file only", () => {
    expect(idsOf("src/codec/decoder.ts")).toEqual(["missingBarrel"])
    expect(idsOf("src/codec/encoder.ts")).toEqual([])
  })

  it("accepts an internal-only directory that says so, and reports the comment without a reason", () => {
    expect(
      idsOf(
        "src/codec/decoder.ts",
        `// internal-directory: the plugin's private modules\n${ModuleSource}`
      )
    ).toEqual([])
    expect(
      idsOf("src/codec/decoder.ts", `// internal-directory\n${ModuleSource}`)
    ).toEqual(["exceptionWithoutReason"])
  })

  it("reports barrel statements that are no export-all line, and a specifier without its extension", () => {
    expect(
      idsOf(
        "src/index.ts",
        `
export * from "./frames"
export { Size } from "./frames.js"
export * as frames from "./frames.js"
export const Version = 1
`
      )
    ).toEqual([
      "barrelExtension",
      "barrelStatement",
      "barrelStatement",
      "barrelStatement"
    ])
  })

  it("accepts one default re-export in a barrel, and reports a second", () => {
    expect(
      idsOf(
        "src/index.ts",
        `${BarrelSource}export { default } from "./frames.js"\n`
      )
    ).toEqual([])
    expect(
      idsOf(
        "src/index.ts",
        `${BarrelSource}export { default } from "./frames.js"\nexport { default } from "./other.js"\n`
      )
    ).toEqual(["secondDefaultExport"])
  })

  it("reports a renamed default re-export and other named re-exports", () => {
    expect(
      idsOf(
        "src/index.ts",
        'export { default as Frames } from "./frames.js"\nexport { default, Size } from "./frames.js"\nexport { Size } from "./frames.js"\n'
      )
    ).toEqual(["barrelStatement", "barrelStatement", "barrelStatement"])
  })

  it("reports a declaration in a barrel, as no barrel is exempt", () => {
    expect(
      idsOf("src/index.ts", `${BarrelSource}export function setup(): void {}\n`)
    ).toEqual(["barrelStatement"])
  })

  it("reports a wholesale re-export of another package, in any file", () => {
    expect(
      idsOf("src/frames.ts", 'export * from "zod"\nexport type * from "zod"\n')
    ).toEqual(["packageWildcard"])
  })
})
