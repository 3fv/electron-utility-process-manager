import { execFileSync } from "node:child_process"
import Fs from "node:fs"
import Path from "node:path"

/**
 * The repository's files, as the standard's conformance checks read them: the
 * files git tracks or would track (untracked files that are not ignored), so a
 * violation is found before it is committed.
 */
export namespace RepositoryFiles {
  /** The repository root. */
  export const RootPath = Path.resolve(__dirname, "..", "..")

  /** The extensions of text that holds code and so comments. */
  export const CodeExtensions = [
    ".ts",
    ".tsx",
    ".mts",
    ".cts",
    ".js",
    ".jsx",
    ".mjs",
    ".cjs"
  ]

  /**
   * The paths git reports, relative to the root, with `/` separators.
   *
   * @param args the arguments of the `git ls-files` command
   * @returns the paths of the files that exist
   */
  function listGitFiles(args: string[]): string[] {
    return execFileSync("git", ["ls-files", "-z", ...args], {
      cwd: RootPath,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024
    })
      .split("\0")
      .filter(
        file => file.length > 0 && Fs.existsSync(Path.join(RootPath, file))
      )
  }

  /**
   * The files git tracks, and those it would track.
   *
   * @returns the relative paths, sorted
   */
  export function list(): string[] {
    return listGitFiles(["--cached", "--others", "--exclude-standard"]).sort()
  }

  /**
   * The files in git's index.
   *
   * @returns the relative paths, sorted
   */
  export function listIndexed(): string[] {
    return listGitFiles([]).sort()
  }

  /**
   * A file's content, when it is text.
   *
   * @param file the file, relative to the root
   * @returns the text, or an empty string for a binary file
   */
  export function readText(file: string): string {
    const bytes = Fs.readFileSync(Path.join(RootPath, file))

    return bytes.subarray(0, 8000).includes(0) ? "" : bytes.toString("utf8")
  }

  /**
   * Whether a file is a README, in any case.
   *
   * @param file the file's name
   * @returns true for `README.md`
   */
  export function isReadme(file: string): boolean {
    return file === "README.md"
  }

  /**
   * The default export of an ES module of the repository, as JSON: the module
   * runs in a Node process of its own, since a test runs as CommonJS.
   *
   * @param subpath the module, relative to the root
   * @returns the parsed JSON of the default export
   */
  export function readDefaultExport<T>(subpath: string): T {
    const script = [
      'import { pathToFileURL } from "node:url"',
      "const module = await import(pathToFileURL(process.argv[1]).href)",
      "console.log(JSON.stringify(module.default))"
    ].join(";")

    return JSON.parse(
      execFileSync(
        process.execPath,
        ["--input-type=module", "-e", script, Path.join(RootPath, subpath)],
        { cwd: RootPath, encoding: "utf8" }
      )
    )
  }
}
