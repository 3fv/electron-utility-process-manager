#!/usr/bin/env node
/**
 * Removes the build and generated output: `lib/`, `build/` and
 * `tests/generated/`. `coverage/` stays, so a report survives a later clean.
 */
import Fs from "node:fs"

/** The output removed, relative to the working directory. */
const OutputSubpaths = ["lib", "build", "tests/generated"]

for (const subpath of OutputSubpaths) {
  Fs.rmSync(subpath, { recursive: true, force: true })
}
