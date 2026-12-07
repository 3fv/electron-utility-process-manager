import Fs from "node:fs"
import OS from "node:os"
import Path from "node:path"

import { afterAll, beforeAll } from "@jest/globals"

import { messageIdsOf } from "./rule-linter.mjs"

/** The prefix of the temporary directories the rule tests write their trees in. */
const TemporaryPrefix = "lint-rule-tree-"

/**
 * Writes `files` (a map of relative path to text) into a new temporary
 * directory and returns that directory.
 */
export function writeSourceTree(files) {
  const rootDir = Fs.mkdtempSync(Path.join(OS.tmpdir(), TemporaryPrefix))

  files.forEach((text, file) => {
    Fs.mkdirSync(Path.dirname(Path.join(rootDir, file)), { recursive: true })
    Fs.writeFileSync(Path.join(rootDir, file), text)
  })
  return rootDir
}

/** Removes a tree `writeSourceTree` wrote. */
export function removeSourceTree(rootDir) {
  Fs.rmSync(rootDir, { recursive: true, force: true })
}

/**
 * Writes `files` (a map of relative path to text) before the tests of the
 * calling suite and removes them after. Returns `idsOf(rule, file, code)`: the
 * message ids `rule` reports for `code` (by default the text of `file`) as the
 * file `file` of the tree.
 */
export function useSourceTree(files) {
  let rootDir = ""

  beforeAll(() => {
    rootDir = writeSourceTree(files)
  })
  afterAll(() => removeSourceTree(rootDir))

  return (rule, file, code = files.get(file)) =>
    messageIdsOf(rule, code, {
      filename: Path.join(rootDir, file),
      cwd: rootDir
    })
}
