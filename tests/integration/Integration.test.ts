import { spawn } from "node:child_process"
import Fs from "node:fs"
import OS from "node:os"
import Path from "node:path"
import { beforeAll, describe, expect, it } from "@jest/globals"
import { Deferred } from "@3fv/deferred"

/** What a fixture scenario reported. */
interface ScenarioReport {
  /** What the scenario shows. */
  name: string
  /** Whether its assertions held. */
  ok: boolean
  /** Why they did not. */
  detail?: string
}

/** The fixture that forks the utility process and opens the hidden renderer. */
const MainFixture = Path.join(__dirname, "fixtures", "main.cjs"),
  /** How long the whole Electron run may take, in milliseconds. */
  RunTimeoutMs = 120_000,
  /** The names of the scenarios the fixture must report. */
  ExpectedScenarios = [
    "main client: request and response",
    "main client: a failing handler rejects the request",
    "main client: an unknown request is answered with an error",
    "main client: an event pushed by the service arrives",
    "main client: an event posted to the service is echoed",
    "main client: a request that gets no answer is cancelled when the client closes",
    "renderer client: request and response",
    "renderer client: a failing handler rejects the request",
    "renderer client: an event pushed by the service arrives",
    "renderer client: an event posted to the service is echoed",
    "renderer client: the service knows the client until its port closes",
    "service exit: a crash rejects every pending request and tells the exit handlers",
    "service exit: stop() ends the process and the exit is expected"
  ]

/**
 * Run the fixture main process in Electron and read its report.
 *
 * @returns the scenarios the fixture reported
 */
async function runFixture(): Promise<ScenarioReport[]> {
  const reportPath = Fs.mkdtempSync(Path.join(OS.tmpdir(), "upm-integration-")),
    reportFile = Path.join(reportPath, "report.json"),
    // the Electron binary path, as the `electron` package exports it
    electronFile: string = require("electron"),
    exited = new Deferred<number>(),
    child = spawn(
      electronFile,
      [MainFixture, ...(process.env.CI ? ["--no-sandbox"] : [])],
      {
        stdio: "ignore",
        env: { ...process.env, UPM_REPORT_FILE: reportFile }
      }
    ),
    timer = setTimeout(() => child.kill("SIGKILL"), RunTimeoutMs)

  child.on("exit", code => exited.resolve(code ?? -1))
  try {
    await exited.promise
    return JSON.parse(Fs.readFileSync(reportFile, "utf8"))
  } finally {
    clearTimeout(timer)
    Fs.rmSync(reportPath, { recursive: true, force: true })
  }
}

describe("Electron processes", () => {
  const reports = new Map<string, ScenarioReport>()

  beforeAll(async () => {
    for (const report of await runFixture()) {
      reports.set(report.name, report)
    }
  }, RunTimeoutMs)

  it("ran every scenario", () => {
    expect([...reports.keys()].sort()).toEqual([...ExpectedScenarios].sort())
  })

  it.each(ExpectedScenarios)("%s", name => {
    const report = reports.get(name)

    expect(report?.detail).toBeUndefined()
    expect(report?.ok).toBe(true)
  })
})
