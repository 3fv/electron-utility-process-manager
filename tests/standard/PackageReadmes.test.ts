import { describe, expect, it } from "@jest/globals"
import Path from "node:path"
import { RepositoryFiles } from "./RepositoryFiles"

describe("package manifests", () => {
  it("have a README.md beside them", () => {
    const files = new Set(RepositoryFiles.list()),
      missing = [...files]
        .filter(file => Path.posix.basename(file) === "package.json")
        .map(file => Path.posix.join(Path.posix.dirname(file), "README.md"))
        .filter(readme => !files.has(readme))

    expect(missing).toEqual([])
  })
})
