#!/usr/bin/env node
/**
 * Fails when the lockfile's importers hold a `link:` or `file:` dependency that
 * resolves outside the repository, or is absolute: such a lockfile only
 * installs on the machine that wrote it. It reads the staged lockfile, and the
 * working-tree file when none is staged.
 */
import { execFileSync } from "node:child_process"
import Fs from "node:fs"
import Path from "node:path"
import { RootPath } from "./standard-files.mjs"

/** The lockfile's name. */
const LockfileName = "pnpm-lock.yaml",
  /** A dependency line whose value is a `link:` or `file:` reference. */
  ReferencePattern =
    /^\s+(?:specifier|version):\s*["']?((?:link|file):[^"'(\s]*)/,
  /** An importer's key, at two spaces of indent. */
  ImporterPattern = /^ {2}["']?([^"'\s:][^"':]*)["']?:\s*$/

/**
 * The lockfile's text and where it came from.
 *
 * @returns the text and a description of the source
 */
function readLockfile() {
  try {
    return {
      text: execFileSync("git", ["show", `:${LockfileName}`], {
        cwd: RootPath,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        maxBuffer: 256 * 1024 * 1024
      }),
      source: "staged"
    }
  } catch {
    return {
      text: Fs.readFileSync(Path.join(RootPath, LockfileName), "utf8"),
      source: "working tree (the lockfile is not staged or tracked)"
    }
  }
}

/**
 * The references of the importers section that leave the repository.
 *
 * @param {string} text the lockfile's text
 * @returns {string[]} one description per offending reference
 */
function findEscapingReferences(text) {
  const found = new Set()
  let section = "",
    importer = "."

  for (const line of text.split("\n")) {
    if (/^\S/.test(line)) {
      section = line.replace(/:.*$/, "")
    }
    const importerMatch =
        section === "importers" ? ImporterPattern.exec(line) : null,
      reference = section === "importers" ? ReferencePattern.exec(line) : null

    if (importerMatch) {
      importer = importerMatch[1]
    }
    if (reference) {
      const target = reference[1].replace(/^(?:link|file):/, ""),
        resolved = Path.resolve(RootPath, importer, target),
        inside =
          resolved === RootPath || resolved.startsWith(`${RootPath}${Path.sep}`)

      if (Path.isAbsolute(target) || !inside) {
        found.add(`importer ${importer}: ${reference[1]} -> ${resolved}`)
      }
    }
  }
  return [...found]
}

/** The lockfile and its source. */
const { text, source } = readLockfile(),
  /** The references that leave the repository. */
  escaping = findEscapingReferences(text)

console.info(`lockfile:verify: reading the ${source} ${LockfileName}`)
if (escaping.length > 0) {
  console.error("lockfile:verify: references outside the repository root:")
  escaping.forEach(line => console.error(`  ${line}`))
  process.exit(1)
}
console.info(
  "lockfile:verify: no link: or file: reference leaves the repository"
)
