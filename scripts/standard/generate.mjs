#!/usr/bin/env node
/**
 * Runs the repository's test generators, `scripts/generators/*.{mjs,ts}`, in
 * name order; each writes its tests under `tests/generated/`. A repository
 * without generators has nothing to run.
 */
import Fs from "node:fs"
import Path from "node:path"
import { spawnSync } from "node:child_process"

/** The repository root. */
const RootPath = Path.resolve(import.meta.dirname, "..", ".."),
  /** The directory of the generators. */
  GeneratorsPath = Path.join(RootPath, "scripts", "generators"),
  /** A generator: a module Node runs directly. */
  GeneratorPattern = /\.(mjs|ts)$/,
  /** The generators, in name order. */
  generatorNames = Fs.existsSync(GeneratorsPath)
    ? Fs.readdirSync(GeneratorsPath)
        .filter(name => GeneratorPattern.test(name))
        .sort()
    : []

for (const name of generatorNames) {
  /** The generator's exit status. */
  const { status } = spawnSync(
    process.execPath,
    [Path.join(GeneratorsPath, name)],
    { cwd: RootPath, stdio: "inherit" }
  )

  if (status !== 0) {
    process.exit(status ?? 1)
  }
}
