import Path from "node:path"

import { afterAll, beforeAll, describe, expect, it } from "@jest/globals"

import {
  listExistingScanSubpaths,
  listScanPaths,
  listSourceDirectoryPaths,
  listSourceFiles,
  ScanSubpaths
} from "../../scripts/lint/lint-source-files.mjs"
import {
  removeSourceTree,
  writeSourceTree
} from "../helpers/lint/source-tree.mjs"

/**
 * A repository without the optional `scripts`, `examples` and `benchmarks`
 * directories.
 */
const Files = new Map([
    ["src/index.ts", "export const value = 1\n"],
    ["src/nested/item.ts", "export const item = 2\n"],
    ["tests/index.test.ts", "export const checked = true\n"],
    ["eslint.config.mjs", "export default []\n"]
  ]),
  /** The directories a repository may leave out. */
  OptionalSubpaths = ["examples", "benchmarks"]

describe("the scanned directories", () => {
  let rootDir = ""

  /** `paths` relative to the tree's root, sorted. */
  const relativeTo = paths =>
    paths.map(path => Path.relative(rootDir, path)).sort()

  beforeAll(() => {
    rootDir = writeSourceTree(Files)
  })
  afterAll(() => removeSourceTree(rootDir))

  it("include examples and benchmarks", () => {
    expect(ScanSubpaths).toEqual(expect.arrayContaining(OptionalSubpaths))
  })

  it("skip the directories the repository does not have", () => {
    expect(listExistingScanSubpaths(rootDir)).toEqual(["src", "tests", "."])
  })

  it("give a directory-walking tool only paths that exist", () => {
    expect(listScanPaths(rootDir)).toEqual([
      "src",
      "tests",
      "eslint.config.mjs"
    ])
  })

  it("list the source files and directories of the directories present", () => {
    expect(relativeTo(listSourceFiles(rootDir))).toEqual(
      [...Files.keys()].sort()
    )
    expect(relativeTo(listSourceDirectoryPaths(rootDir))).toEqual([
      "src",
      Path.join("src", "nested"),
      "tests"
    ])
  })
})
