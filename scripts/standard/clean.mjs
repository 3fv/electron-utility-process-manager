#!/usr/bin/env node
/**
 * Removes the build and generated output: `lib/`, `build/` and
 * `tests/generated/`. `coverage/` stays, so a report survives a later clean.
 */
import Fs from "node:fs"
import Path from "node:path"

/** The repository root. */
const RootPath = Path.resolve(import.meta.dirname, "..", ".."),
  /** The output removed, relative to the root. */
  OutputSubpaths = ["lib", "build", "tests/generated"]

for (const subpath of OutputSubpaths) {
  Fs.rmSync(Path.join(RootPath, subpath), { recursive: true, force: true })
}
