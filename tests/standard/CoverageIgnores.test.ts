import { describe, expect, it } from "@jest/globals"
import Fs from "node:fs"
import Path from "node:path"
import { RepositoryFiles } from "./RepositoryFiles"

/** A comment that excludes code from coverage. */
const IgnoreCommentPattern = /\b(?:istanbul|c8|v8) ignore\b/,
  /** A line of a compiled CommonJS module that is no code of the source. */
  PreambleLinePattern =
    /^\s*(?:"use strict";|Object\.defineProperty\(exports, "__esModule", \{ value: true \}\);|\/\/# sourceMappingURL=\S+)?\s*$/

/**
 * The compiled modules that hold only the CommonJS preamble.
 *
 * @returns the files, relative to the root, sorted
 */
function listEmptyModules(): string[] {
  return Fs.globSync("lib/cjs/**/*.js", { cwd: RepositoryFiles.RootPath })
    .map(file => file.split(Path.sep).join("/"))
    .filter(file =>
      Fs.readFileSync(Path.join(RepositoryFiles.RootPath, file), "utf8")
        .split("\n")
        .every(line => PreambleLinePattern.test(line))
    )
    .sort()
}

/** The part of the Jest configuration these checks read. */
interface JestConfig {
  /** The globs of the files coverage is collected from. */
  collectCoverageFrom: string[]
}

describe("coverage ignores", () => {
  it("keeps coverage-ignore comments out of src/", () => {
    const offending = RepositoryFiles.list()
      .filter(file => file.startsWith("src/"))
      .filter(file => IgnoreCommentPattern.test(RepositoryFiles.readText(file)))

    expect(offending).toEqual([])
  })

  it("excludes from jest coverage only the empty compiled modules", () => {
    const { collectCoverageFrom } =
        RepositoryFiles.readDefaultExport<JestConfig>("jest.config.mjs"),
      excluded = collectCoverageFrom
        .filter(pattern => pattern.startsWith("!"))
        .map(pattern => pattern.slice(1))
        .sort()

    expect(Fs.existsSync(Path.join(RepositoryFiles.RootPath, "lib/cjs"))).toBe(
      true
    )
    expect(excluded).toEqual(listEmptyModules())
  })
})
