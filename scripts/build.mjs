#!/usr/bin/env node
/**
 * Builds the package with the TypeScript compiler: CommonJS to `lib/cjs` and
 * ESM to `lib/esm`, each holding a `package.json` that sets its module type.
 * `--watch` keeps the compiler running and rebuilds on change.
 */
import Fs from "node:fs"
import Path from "node:path"
import { spawnSync } from "node:child_process"

/** The repository root. */
const RootPath = Path.resolve(import.meta.dirname, ".."),
  /** Each output directory and the module type its `package.json` declares. */
  OutputTypes = { cjs: "commonjs", esm: "module" },
  /** The compiler's arguments: build the solution, passing `--watch` through. */
  CompilerArgs = ["-b", "tsconfig.json", ...process.argv.slice(2)]

for (const [name, type] of Object.entries(OutputTypes)) {
  /** The build output of one module format. */
  const outputPath = Path.join(RootPath, "lib", name)

  Fs.mkdirSync(outputPath, { recursive: true })
  Fs.writeFileSync(
    Path.join(outputPath, "package.json"),
    `${JSON.stringify({ type })}\n`
  )
}

/** The compiler's exit status. */
const { status } = spawnSync("tsc", CompilerArgs, {
  cwd: RootPath,
  stdio: "inherit"
})

process.exit(status ?? 1)
