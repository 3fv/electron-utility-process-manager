/**
 * The source files the workspace-wide lint rules read, and the places they
 * are read from: every TypeScript and JavaScript file of the workspace (the
 * whole repository but dependencies, build and generated output, and agent
 * tool state), as `eslint.config.mjs` lints them. Shared by the rules of this
 * directory. A rule whose subject only TypeScript has (an enum, a type)
 * finds nothing to read in a JavaScript file and reads it all the same.
 */

import Fs from "node:fs"
import Path from "node:path"
import ts from "typescript"

/** The repository root: two levels above this directory. */
export const RootPath = Path.resolve(import.meta.dirname, "..", "..")

/**
 * The directories scanned, relative to the workspace root. Each is read
 * recursively, except `RootScanSubpath`, of which only the files directly in it
 * are read (the root's configuration files). Every one is optional: a
 * repository without `examples` or `benchmarks` (or any other of them) is
 * scanned the same, and the missing directory is skipped.
 */
export const ScanSubpaths = [
  "src",
  "tests",
  "scripts",
  "examples",
  "benchmarks",
  "."
]

/** The scanned directory of which only the files directly in it are read: the root. */
export const RootScanSubpath = "."

/**
 * Not source: dependencies, build and generated output, test coverage, tool
 * caches (swc's plugin cache, Docusaurus's site state) and agent tool state.
 */
export const ExcludedDirNames = [
  "node_modules",
  "lib",
  "dist",
  "build",
  "generated",
  "coverage",
  ".swc",
  ".docusaurus",
  ".omc",
  ".omx",
  ".remember"
]

/** A TypeScript source file, a declaration file included. */
export const TypeScriptFilePattern = /\.[mc]?tsx?$/

/** The extensions of the source files scanned: TypeScript and JavaScript. */
const SourceExtensions = "{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
  /**
   * The source files scanned below a directory, those of its dot-directories
   * (`.storybook`) included: a glob skips a dot-directory it does not name.
   */
  SourceGlob = [`**/*.${SourceExtensions}`, `**/.*/**/*.${SourceExtensions}`],
  /** The directories scanned below a directory, its dot-directories included. */
  DirectoryGlob = ["**", "**/.*", "**/.*/**"],
  /** The source files directly in the root, its dotfiles included (`.pnpmfile.cjs`). */
  RootSourceGlob = `{,.}*.${SourceExtensions}`,
  /** The fewest characters of a reason an ignore comment must give after its colon. */
  IgnoreReasonPattern = /^:\s*\S.{7,}/

/**
 * The entries of `scanSubpaths` that are directories of `rootDir`: the scan
 * skips a directory the repository does not have, as every scanned directory
 * is optional.
 */
export function listExistingScanSubpaths(
  rootDir = RootPath,
  scanSubpaths = ScanSubpaths
) {
  return scanSubpaths.filter(dir => {
    const directory = Path.join(rootDir, dir)

    return Fs.existsSync(directory) && Fs.statSync(directory).isDirectory()
  })
}

/** The scanned source files under `scanSubpaths` of `rootDir`, as absolute paths. */
export function listSourceFiles(
  rootDir = RootPath,
  scanSubpaths = ScanSubpaths
) {
  return [
    ...new Set(
      listExistingScanSubpaths(rootDir, scanSubpaths).flatMap(dir =>
        Fs.globSync(dir === RootScanSubpath ? RootSourceGlob : SourceGlob, {
          cwd: Path.join(rootDir, dir),
          exclude: name => ExcludedDirNames.includes(name)
        }).map(file => Path.join(rootDir, dir, file))
      )
    )
  ]
}

/** The scanned directories under `scanSubpaths` of `rootDir`, as absolute paths. */
export function listSourceDirectoryPaths(
  rootDir = RootPath,
  scanSubpaths = ScanSubpaths
) {
  return listExistingScanSubpaths(rootDir, scanSubpaths)
    .filter(dir => dir !== RootScanSubpath)
    .flatMap(dir =>
      Fs.globSync(DirectoryGlob, {
        cwd: Path.join(rootDir, dir),
        withFileTypes: true,
        exclude: ({ name }) => ExcludedDirNames.includes(name)
      })
        .filter(entry => entry.isDirectory())
        .map(({ parentPath, name }) => Path.join(parentPath, name))
    )
    .filter((directory, index, all) => all.indexOf(directory) === index)
}

/**
 * The paths a tool that walks directories itself (`jscpd`) is given for
 * `scanSubpaths`, relative to `rootDir`: each recursive directory the
 * repository has, and the source files directly in `RootScanSubpath`. Such a
 * tool fails on a path that does not exist, so a missing directory is left out.
 */
export function listScanPaths(rootDir = RootPath, scanSubpaths = ScanSubpaths) {
  return listExistingScanSubpaths(rootDir, scanSubpaths).flatMap(dir =>
    dir === RootScanSubpath
      ? listSourceFiles(rootDir, [RootScanSubpath]).map(file =>
          Path.relative(rootDir, file)
        )
      : [dir]
  )
}

/** True when the text after an ignore marker states a reason (`: <reason>`). */
export function hasIgnoreReason(textAfterMarker) {
  return IgnoreReasonPattern.test(textAfterMarker.trim().replace(/\*\/$/, ""))
}

/** The text of every scanned source file by absolute path, read on first use. */
let sourceTexts = null

/** The text of every scanned source file, read once per process. */
export function readSourceTexts() {
  sourceTexts ??= new Map(
    listSourceFiles().map(file => [file, Fs.readFileSync(file, "utf8")])
  )
  return sourceTexts
}

/** The directory and file names of `file` below `rootDir`, in order. */
export function pathSegments(file, rootDir = RootPath) {
  return Path.relative(rootDir, file).split(Path.sep)
}

/** `file:line`, relative to the workspace root. */
export function describeLocation(file, line) {
  return `${Path.relative(RootPath, file)}:${line}`
}

/**
 * The enums declared in `file`, parsed with the TypeScript AST:
 * `{ sourceFile, declarations }`, the declarations in source order.
 */
export function readEnumDeclarations(file) {
  const sourceFile = ts.createSourceFile(
      file,
      Fs.readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true
    ),
    declarations = []

  /** Collects the enum declarations of `node` and its descendants. */
  function visit(node) {
    if (ts.isEnumDeclaration(node)) {
      declarations.push(node)
    }
    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
  return { sourceFile, declarations }
}

/** The comments directly before `node` in `sourceFile` (TypeScript AST), as one text. */
export function leadingComments(node, sourceFile) {
  const text = sourceFile.getFullText()

  return (ts.getLeadingCommentRanges(text, node.getFullStart()) ?? [])
    .map(({ pos, end }) => text.slice(pos, end))
    .join("\n")
}
