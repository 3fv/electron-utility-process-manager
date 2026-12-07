#!/usr/bin/env node
/**
 * Compares this repository's `manifest.json` with each sibling library's, and
 * recomputes each sibling's file hashes: any difference, and any library that
 * is not beside this repository, fails the run.
 */
import {
  LibraryNames,
  RootPath,
  computeHashes,
  describeDiff,
  diffHashes,
  listSiblings,
  readManifest
} from "./standard-files.mjs"
import Fs from "node:fs"
import Path from "node:path"

/** This repository's package name. */
const ownName = JSON.parse(
    Fs.readFileSync(Path.join(RootPath, "package.json"), "utf8")
  ).name,
  /** This repository's manifest. */
  canonical = readManifest(),
  /** The libraries found beside this repository. */
  siblings = listSiblings(),
  /** What differs, one line each. */
  problems = LibraryNames.filter(
    name => name !== ownName && !siblings.some(sibling => sibling.name === name)
  ).map(name => `${name}: not found beside ${RootPath}`)

if (!canonical) {
  problems.push("this repository has no manifest.json")
}

for (const sibling of siblings) {
  /** The sibling's manifest. */
  const manifest = readManifest(sibling.path),
    /** The sibling's differences. */
    lines = !manifest
      ? ["no manifest.json"]
      : [
          ...describeDiff(diffHashes(canonical ?? {}, manifest)).map(
            line => `manifest ${line}`
          ),
          ...describeDiff(
            diffHashes(canonical ?? {}, computeHashes(sibling.path))
          )
        ]

  problems.push(...lines.map(line => `${sibling.name}: ${line}`))
}

if (problems.length > 0) {
  console.error("standard:verify-siblings: the siblings differ")
  problems.forEach(problem => console.error(`  ${problem}`))
  process.exit(1)
}
console.info(`standard:verify-siblings: ${siblings.length} siblings match`)
