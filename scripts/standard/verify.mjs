#!/usr/bin/env node
/**
 * Recomputes the hashes of this repository's standard files and compares them
 * with `manifest.json`; a missing, extra or changed file fails the run.
 */
import {
  computeHashes,
  describeDiff,
  diffHashes,
  isCleanDiff,
  readManifest
} from "./standard-files.mjs"

/** The manifest's hashes, or none when the repository has no manifest. */
const expected = readManifest()

if (!expected) {
  console.error("standard:verify: scripts/standard/manifest.json is missing")
  process.exit(1)
}

/** The differences between the manifest and the files. */
const diff = diffHashes(expected, computeHashes())

if (!isCleanDiff(diff)) {
  console.error("standard:verify: the standard files differ from the manifest")
  describeDiff(diff).forEach(line => console.error(`  ${line}`))
  process.exit(1)
}
console.info(
  `standard:verify: ${Object.keys(expected).length} standard files match the manifest`
)
