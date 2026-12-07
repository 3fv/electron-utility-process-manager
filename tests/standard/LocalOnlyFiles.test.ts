import { describe, expect, it } from "@jest/globals"
import { RepositoryFiles } from "./RepositoryFiles"

/** The files and folders of an editor or a shell that stay on one machine. */
const LocalOnlyPattern =
  /(^|\/)(\.idea|\.vscode)\/|\.iml$|(^|\/)(\.envrc|\.env|\.env-local)$/

describe("local-only files", () => {
  it("are not tracked", () => {
    expect(
      RepositoryFiles.list().filter(file => LocalOnlyPattern.test(file))
    ).toEqual([])
  })
})
