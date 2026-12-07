import { describe, expect, it } from "@jest/globals"
import { spawnSync } from "node:child_process"
import Path from "node:path"
import { RepositoryFiles } from "./RepositoryFiles"

describe("standard files", () => {
  it("match scripts/standard/manifest.json", () => {
    const { status, stderr } = spawnSync(
      process.execPath,
      [Path.join(RepositoryFiles.RootPath, "scripts/standard/verify.mjs")],
      { encoding: "utf8" }
    )

    expect({ status, stderr }).toEqual({ status: 0, stderr: "" })
  })
})
