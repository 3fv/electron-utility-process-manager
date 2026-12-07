#!/usr/bin/env node
/**
 * Runs a built example (`pnpm build:examples`) in Electron.
 *
 * - `--example=<simple|complex>` picks the example.
 * - `--break` pauses the main process until a debugger attaches.
 * - `--smoke` runs the example once without a visible window and exits with
 *   code 0 when the renderer got its answer, within `SmokeTimeoutMs`.
 *
 * Without `--smoke` the example runs under electronmon, which restarts it when
 * the example or the library is rebuilt.
 */
import Fs from "node:fs"
import Path from "node:path"
import { spawnSync } from "node:child_process"
import { parseArgs } from "node:util"
import ElectronMon from "electronmon"
import electronFile from "electron"

/** The repository root. */
const RootPath = Path.resolve(import.meta.dirname, ".."),
  /** The inspector port of the main process. */
  InspectPort = 9339,
  /** How long a smoke run may take, in milliseconds. */
  SmokeTimeoutMs = 60_000,
  /** The files electronmon does not watch. */
  IgnoredPatterns = [
    "!.idea",
    "!.idea/**/*",
    "!src",
    "!src/**/*",
    "!**.ts",
    "!**/*~",
    "!node_modules",
    "!node_modules/**/*",
    "!.*",
    "!**/*.map",
    "!**/*.ts"
  ],
  /** What the command line asked for. */
  Options = parseArgs({
    options: {
      example: { type: "string" },
      break: { type: "boolean", default: false },
      smoke: { type: "boolean", default: false }
    }
  }).values,
  /** The example to run. */
  exampleName = Options.example,
  /** The built main process of the example. */
  mainFile = Path.join(
    RootPath,
    "examples",
    "lib-examples",
    `${exampleName}`,
    `${exampleName}Main.js`
  )

/**
 * Print an error and exit.
 *
 * @param message what went wrong
 */
function die(message) {
  console.error(`ERROR: ${message}`)
  process.exit(1)
}

if (!exampleName) {
  die("Example name is required --example=simple")
}
if (!Fs.existsSync(mainFile)) {
  die(`Example ${mainFile} does not exist, did build succeed before running?`)
}

if (Options.smoke) {
  /** How the smoke run ended. */
  const result = spawnSync(
    electronFile,
    [mainFile, "--smoke", ...(process.env.CI ? ["--no-sandbox"] : [])],
    { cwd: RootPath, stdio: "inherit", timeout: SmokeTimeoutMs }
  )

  process.exit(
    result.status ?? die(`The smoke run failed: ${result.error?.message}`)
  )
}

try {
  await ElectronMon({
    cwd: RootPath,
    args: [`--inspect${Options.break ? "-brk" : ""}=${InspectPort}`, mainFile],
    patterns: [
      `examples/lib-examples/${exampleName}/**/*.*`,
      "examples/lib-examples/common/**/*.*",
      "lib/cjs/**/*",
      ...IgnoredPatterns
    ]
  })
} catch (err) {
  die(`Failed ${err.message}`)
}
