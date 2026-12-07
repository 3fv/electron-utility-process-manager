import { describe, expect, it } from "@jest/globals"
import { execFileSync, spawnSync } from "node:child_process"
import { RepositoryFiles } from "./RepositoryFiles"

describe("generated tests", () => {
  it("git-ignores tests/generated", () => {
    const { status } = spawnSync(
      "git",
      ["check-ignore", "--quiet", "tests/generated/probe.test.ts"],
      { cwd: RepositoryFiles.RootPath }
    )

    expect(status).toBe(0)
  })

  it("tracks nothing under tests/generated", () => {
    const tracked = execFileSync("git", ["ls-files", "tests/generated"], {
      cwd: RepositoryFiles.RootPath,
      encoding: "utf8"
    })

    expect(tracked).toBe("")
  })
})
