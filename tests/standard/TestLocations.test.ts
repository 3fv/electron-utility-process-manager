import { describe, expect, it } from "@jest/globals"
import { RepositoryFiles } from "./RepositoryFiles"

/** A test file by its name, or a folder of tests. */
const TestPathPattern = /\.(test|spec)\.|(^|\/)__tests__\//

describe("test locations", () => {
  it("keeps every test file under tests/", () => {
    const outside = RepositoryFiles.list().filter(
      file => TestPathPattern.test(file) && !file.startsWith("tests/")
    )

    expect(outside).toEqual([])
  })
})
