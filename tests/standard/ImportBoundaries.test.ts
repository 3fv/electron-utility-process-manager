import { describe, expect, it } from "@jest/globals"
import Fs from "node:fs"
import Path from "node:path"
import ts from "typescript"
import { RepositoryFiles } from "./RepositoryFiles"

/** The folder names that are a source root. */
const SourceDirectoryNames = new Set(["src", "source"]),
  /** The folders the scan skips: dependencies, output and tool state. */
  SkippedDirectoryNames = new Set([
    "node_modules",
    "lib",
    "dist",
    "coverage",
    "build",
    ".git",
    ".idea",
    ".omc",
    ".remember",
    "apidoc"
  ]),
  /** The paths the scan skips, relative to the root. */
  SkippedSubpaths = ["examples/lib-examples"],
  /** The extensions of the files that hold import statements. */
  ScannedExtensions = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs"]),
  /** A statement assembled at run time, so this file holds no crossing specifier itself. */
  importOf = (specifier: string) =>
    `import { X } from ${JSON.stringify(specifier)}`,
  /** A `require` call assembled at run time. */
  commonJsOf = (specifier: string) =>
    `const x = require(${JSON.stringify(specifier)})`

/**
 * The files to scan below a folder.
 *
 * @param folder the absolute folder
 * @returns the absolute files
 */
function listScannedFiles(folder: string): string[] {
  return Fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const full = Path.join(folder, entry.name),
      subpath = Path.relative(RepositoryFiles.RootPath, full)
        .split(Path.sep)
        .join("/")

    return entry.isDirectory()
      ? SkippedDirectoryNames.has(entry.name) ||
        SkippedSubpaths.includes(subpath)
        ? []
        : listScannedFiles(full)
      : ScannedExtensions.has(Path.extname(entry.name))
        ? [full]
        : []
  })
}

/**
 * The nearest source root on a path below the repository root.
 *
 * @param subpath the path, relative to the repository root
 * @returns the source root, or an empty string outside every source root
 */
function sourceRootOf(subpath: string): string {
  const parts = subpath.split("/").slice(0, -1),
    last = parts.findLastIndex(part => SourceDirectoryNames.has(part))

  return last < 0 ? "" : parts.slice(0, last + 1).join("/")
}

/**
 * The module specifiers a source names: in import and export declarations, and
 * as the string argument of `require()` and `import()` calls. A string that
 * merely holds such a statement (a lint fixture) is no specifier.
 *
 * @param subpath the file's name
 * @param code the file's text
 * @returns the specifiers
 */
function listSpecifiers(subpath: string, code: string): string[] {
  const source = ts.createSourceFile(
      subpath,
      code,
      ts.ScriptTarget.Latest,
      true
    ),
    specifiers: string[] = [],
    visit = (node: ts.Node) => {
      const named =
        ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
          ? node.moduleSpecifier
          : ts.isCallExpression(node) &&
              (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
                (ts.isIdentifier(node.expression) &&
                  node.expression.text === "require")) &&
              node.arguments.length > 0
            ? node.arguments[0]
            : ts.isExternalModuleReference(node)
              ? node.expression
              : null

      if (named && ts.isStringLiteralLike(named)) {
        specifiers.push(named.text)
      }
      ts.forEachChild(node, visit)
    }

  visit(source)
  return specifiers
}

/**
 * The relative specifiers of a file that cross a source boundary.
 *
 * @param subpath the file, relative to the repository root
 * @param code the file's text
 * @returns the specifiers that cross
 */
function crossingImports(subpath: string, code: string): string[] {
  const fromRoot = sourceRootOf(subpath)

  return listSpecifiers(subpath, code)
    .filter(specifier => specifier.startsWith("."))
    .filter(
      specifier =>
        sourceRootOf(
          Path.posix.join(Path.posix.dirname(subpath), specifier, "x")
        ) !== fromRoot
    )
}

describe("import boundaries", () => {
  it("detects imports crossing a src folder in both directions", () => {
    const intoSrc = ["..", "src", "Future"].join("/"),
      outOfSrc = ["..", "tests", "Helpers"].join("/")

    expect(crossingImports("tests/X.ts", importOf(intoSrc))).toEqual([intoSrc])
    expect(crossingImports("src/X.ts", commonJsOf(outOfSrc))).toEqual([
      outOfSrc
    ])
    expect(crossingImports("src/X.ts", importOf("./Vector.js"))).toEqual([])
    expect(crossingImports("tests/X.ts", importOf("@3fv/guard"))).toEqual([])
  })

  it("no file of the repository imports across a src folder", () => {
    const files = listScannedFiles(RepositoryFiles.RootPath),
      violations = files.flatMap(file => {
        const subpath = Path.relative(RepositoryFiles.RootPath, file)
          .split(Path.sep)
          .join("/")

        return crossingImports(subpath, Fs.readFileSync(file, "utf8")).map(
          specifier => `${subpath}: ${specifier}`
        )
      })

    expect(files.length).toBeGreaterThan(0)
    expect(violations).toEqual([])
  })
})
