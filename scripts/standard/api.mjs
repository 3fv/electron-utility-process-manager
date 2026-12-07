#!/usr/bin/env node
/**
 * The package's public API surface.
 *
 * `snapshot` writes `build/api/current.json`: for each `exports` subpath, the
 * names its declaration file exports with a normalized declaration text.
 * `check` compares the snapshot with the latest published version's and fails
 * when a removed or changed name, or a removed subpath, is not named in a
 * backtick span of `CHANGELOG.md`. A package never published passes.
 */
import { spawnSync } from "node:child_process"
import Fs from "node:fs"
import Path from "node:path"
import ts from "typescript"
import { expandSubpaths, pickTarget, readExports } from "./package-exports.mjs"
import { RootPath } from "./standard-files.mjs"

/** The build output directories, relative to the root. */
const SnapshotFile = Path.join(RootPath, "build", "api", "current.json"),
  /** Where the latest published version is downloaded and extracted. */
  BaselinePath = Path.join(RootPath, "build", "api-baseline"),
  /** The conditions that pick a subpath's declaration file. */
  TypeConditions = ["require", "types"],
  /** The compiler options the declaration files are read with. */
  CompilerOptions = {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2022,
    skipLibCheck: true,
    noEmit: true,
    types: []
  }

/**
 * The declaration file of a subpath's target: `types`, else the JavaScript
 * target with its extension swapped.
 *
 * @param {object | string} value the subpath's exports value
 * @param {string} packagePath the package directory
 * @returns {string | null} the declaration file, or none
 */
function findDeclarationFile(value, packagePath) {
  const target = pickTarget(value, TypeConditions),
    candidates = [
      target?.endsWith(".d.ts") ? target : null,
      target?.replace(/\.[cm]?js$/, ".d.ts"),
      target ? `${target}.d.ts` : null
    ].filter(Boolean)

  return (
    candidates
      .map(candidate => Path.join(packagePath, candidate))
      .find(file => Fs.existsSync(file)) ?? null
  )
}

/**
 * The normalized declaration text of an exported symbol.
 *
 * @param {ts.Symbol} symbol the exported symbol
 * @param {ts.TypeChecker} checker the program's checker
 * @returns {string} the declarations, comments dropped and whitespace collapsed
 */
function printSymbol(symbol, checker) {
  const resolved =
      symbol.flags & ts.SymbolFlags.Alias
        ? checker.getAliasedSymbol(symbol)
        : symbol,
    declarations = resolved.declarations?.length
      ? resolved.declarations
      : (symbol.declarations ?? []),
    printer = ts.createPrinter({ removeComments: true })

  return declarations
    .map(declaration =>
      printer.printNode(
        ts.EmitHint.Unspecified,
        declaration,
        declaration.getSourceFile()
      )
    )
    .join("\n")
    .replace(/\s+/g, " ")
    .trim()
}

/**
 * The exported names of declaration files with their normalized text.
 *
 * @param {Record<string, string>} filesBySubpath the declaration file of each subpath
 * @returns {Record<string, Record<string, string>>} the names, by subpath
 */
function readDeclarations(filesBySubpath) {
  const program = ts.createProgram(
      Object.values(filesBySubpath),
      CompilerOptions
    ),
    checker = program.getTypeChecker()

  return Object.fromEntries(
    Object.entries(filesBySubpath).map(([subpath, file]) => {
      const moduleSymbol = checker.getSymbolAtLocation(
        program.getSourceFile(file)
      )

      return [
        subpath,
        Object.fromEntries(
          checker
            .getExportsOfModule(moduleSymbol)
            .map(symbol => [symbol.getName(), printSymbol(symbol, checker)])
            .sort(([left], [right]) => left.localeCompare(right))
        )
      ]
    })
  )
}

/**
 * The API snapshot of a package directory.
 *
 * @param {string} packagePath the directory holding its package.json and build
 * @returns {Record<string, Record<string, string>>} the names, by subpath
 */
function snapshotPackage(packagePath) {
  const manifest = JSON.parse(
      Fs.readFileSync(Path.join(packagePath, "package.json"), "utf8")
    ),
    map = readExports(manifest),
    files = Object.fromEntries(
      expandSubpaths(map, packagePath, TypeConditions)
        .map(({ subpath, pattern }) => [
          subpath,
          findDeclarationFile(
            pattern === subpath
              ? map[subpath]
              : JSON.parse(
                  JSON.stringify(map[pattern]).replaceAll(
                    "*",
                    subpath.slice(pattern.indexOf("*"))
                  )
                ),
            packagePath
          )
        ])
        .filter(([, file]) => file)
    )

  return readDeclarations(files)
}

/**
 * Runs a command in a directory.
 *
 * @param {string} command the executable
 * @param {string[]} args the arguments
 * @param {string} cwd the working directory
 * @returns {{status: number, stdout: string, stderr: string}} the result
 */
function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8" })

  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? ""
  }
}

/**
 * The snapshot of the latest published version, or none when it was never
 * published.
 *
 * @param {string} name the package name
 * @returns {Record<string, Record<string, string>> | null} the baseline
 */
function snapshotLatestPublished(name) {
  Fs.rmSync(BaselinePath, { recursive: true, force: true })
  Fs.mkdirSync(BaselinePath, { recursive: true })
  const packed = run(
    "npm",
    ["pack", `${name}@latest`, "--pack-destination", "."],
    BaselinePath
  )

  if (packed.status !== 0) {
    if (/E404|404 Not Found/.test(packed.stderr)) {
      return null
    }
    console.error(`api:check: npm pack failed\n${packed.stderr}`)
    process.exit(1)
  }
  const tarball = Fs.readdirSync(BaselinePath).find(file =>
      file.endsWith(".tgz")
    ),
    extracted = run("tar", ["-xzf", tarball], BaselinePath)

  if (extracted.status !== 0) {
    console.error(`api:check: tar failed\n${extracted.stderr}`)
    process.exit(1)
  }
  return snapshotPackage(Path.join(BaselinePath, "package"))
}

/**
 * Compares two snapshots.
 *
 * @param {Record<string, Record<string, string>>} baseline the published API
 * @param {Record<string, Record<string, string>>} current the current API
 * @returns {{removedSubpaths: string[], addedSubpaths: string[], removed: string[], added: string[], changed: string[]}} the differences
 */
function diffSnapshots(baseline, current) {
  const shared = Object.keys(baseline).filter(subpath => subpath in current),
    pairs = shared.flatMap(subpath =>
      [
        ...new Set([
          ...Object.keys(baseline[subpath]),
          ...Object.keys(current[subpath])
        ])
      ].map(name => ({ subpath, name }))
    ),
    label = ({ subpath, name }) => `${subpath} ${name}`

  return {
    removedSubpaths: Object.keys(baseline).filter(s => !(s in current)),
    addedSubpaths: Object.keys(current).filter(s => !(s in baseline)),
    removed: pairs
      .filter(({ subpath, name }) => !(name in current[subpath]))
      .map(label),
    added: pairs
      .filter(({ subpath, name }) => !(name in baseline[subpath]))
      .map(label),
    changed: pairs
      .filter(
        ({ subpath, name }) =>
          name in baseline[subpath] &&
          name in current[subpath] &&
          baseline[subpath][name] !== current[subpath][name]
      )
      .map(label)
  }
}

/**
 * Whether the changelog names an identifier in a backtick span.
 *
 * @param {string[]} spans the backtick spans of the changelog
 * @param {string} identifier the name or subpath
 * @returns {boolean} true when a span holds it
 */
function isMentioned(spans, identifier) {
  return spans.some(span => span.includes(identifier))
}

/** The command: `snapshot` or `check`. */
const command = process.argv[2],
  /** This package's manifest. */
  manifest = JSON.parse(
    Fs.readFileSync(Path.join(RootPath, "package.json"), "utf8")
  )

if (!["snapshot", "check"].includes(command)) {
  console.error("usage: api.mjs snapshot|check")
  process.exit(1)
}
if (!Fs.existsSync(Path.join(RootPath, "lib"))) {
  console.error("api: the build is missing: run `pnpm run build` first")
  process.exit(1)
}

/** The current API. */
const current = snapshotPackage(RootPath)

Fs.mkdirSync(Path.dirname(SnapshotFile), { recursive: true })
Fs.writeFileSync(SnapshotFile, `${JSON.stringify(current, null, 2)}\n`)
console.info(
  `api: snapshot of ${Object.keys(current).length} subpaths written to ${Path.relative(RootPath, SnapshotFile)}`
)

if (command === "check") {
  /** The latest published API. */
  const baseline = snapshotLatestPublished(manifest.name)

  if (!baseline) {
    console.info(
      `api:check: ${manifest.name} was never published; nothing to compare`
    )
    process.exit(0)
  }
  /** The differences. */
  const diff = diffSnapshots(baseline, current),
    /** The changelog. */
    changelogFile = Path.join(RootPath, "CHANGELOG.md"),
    /** The backtick spans of the changelog. */
    spans = Fs.existsSync(changelogFile)
      ? [...Fs.readFileSync(changelogFile, "utf8").matchAll(/`([^`]+)`/g)].map(
          match => match[1]
        )
      : [],
    /** The removed or changed items the changelog does not mention. */
    unmentioned = [
      ...diff.removedSubpaths.map(subpath => ({
        text: `removed subpath ${subpath}`,
        identifier: subpath
      })),
      ...[...diff.removed, ...diff.changed].map(item => ({
        text: `${diff.removed.includes(item) ? "removed" : "changed"} ${item}`,
        identifier: item.split(" ")[1]
      }))
    ].filter(({ identifier }) => !isMentioned(spans, identifier))

  console.info(
    `api:check: against the published version: ${diff.addedSubpaths.length} subpaths and ${diff.added.length} names added`
  )
  if (unmentioned.length > 0) {
    console.error(
      `api:check: ${unmentioned.length} removed or changed item(s) are not named in a backtick span of CHANGELOG.md${Fs.existsSync(changelogFile) ? "" : " (the file does not exist)"}:`
    )
    unmentioned.forEach(({ text }) => console.error(`  ${text}`))
    process.exit(1)
  }
  console.info("api:check: every removed or changed item is in CHANGELOG.md")
}
