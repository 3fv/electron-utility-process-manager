/**
 * The one list of the library standard's file set: the files every library
 * that follows the standard carries byte for byte, the manifest that records
 * their hashes, and the helpers that list, hash and compare them.
 */
import Crypto from "node:crypto"
import Fs from "node:fs"
import Path from "node:path"

/** The repository root. */
export const RootPath = Path.resolve(import.meta.dirname, "..", "..")

/** The manifest's file, relative to the root; it never lists itself. */
export const ManifestSubpath = "scripts/standard/manifest.json"

/** The globs of the standard files, relative to the repository root. */
export const StandardGlobs = [
    "STYLE.md",
    "eslint.config.mjs",
    "scripts/lint/**",
    "tests/lint/**",
    "tests/helpers/lint/**",
    "prettier.config.mjs",
    ".prettierignore",
    ".editorconfig",
    ".node-version",
    "jest.config.mjs",
    "tests/standard/**",
    "scripts/standard/**",
    "scripts/build.mjs",
    "tsconfig.base.json",
    ".pnpmfile.cjs",
    ".github/workflows/ci.yml",
    ".github/workflows/release.yml"
  ],
  /** The directories the standard owns: a sibling's other files there are removed. */
  OwnedDirectorySubpaths = [
    "scripts/lint",
    "tests/lint",
    "tests/helpers/lint",
    "tests/standard",
    "scripts/standard"
  ],
  /** The package names of the libraries that follow the standard. */
  LibraryNames = [
    "@3fv/guard",
    "@3fv/deferred",
    "@3fv/prelude-ts",
    "@3fv/ditsy",
    "@3fv/logger-proxy",
    "@3fv/electron-utility-process-manager"
  ]

/**
 * The standard files present in a repository, sorted, relative to its root.
 *
 * @param {string} rootPath the repository root
 * @returns {string[]} the files, with `/` separators
 */
export function listStandardFiles(rootPath = RootPath) {
  const files = StandardGlobs.flatMap(glob =>
    Fs.globSync(glob, { cwd: rootPath })
  )
    .map(file => file.split(Path.sep).join("/"))
    .filter(
      file =>
        file !== ManifestSubpath &&
        Fs.statSync(Path.join(rootPath, file)).isFile()
    )

  return [...new Set(files)].sort()
}

/**
 * The sha256 of a file's bytes.
 *
 * @param {string} file the file
 * @returns {string} the hex digest
 */
export function hashFile(file) {
  return Crypto.createHash("sha256").update(Fs.readFileSync(file)).digest("hex")
}

/**
 * The hash of each standard file present in a repository.
 *
 * @param {string} rootPath the repository root
 * @returns {Record<string, string>} the sha256 by relative file
 */
export function computeHashes(rootPath = RootPath) {
  return Object.fromEntries(
    listStandardFiles(rootPath).map(file => [
      file,
      hashFile(Path.join(rootPath, file))
    ])
  )
}

/**
 * The hashes a repository's manifest records; none when it has no manifest.
 *
 * @param {string} rootPath the repository root
 * @returns {Record<string, string> | null} the sha256 by relative file
 */
export function readManifest(rootPath = RootPath) {
  const file = Path.join(rootPath, ManifestSubpath)

  return Fs.existsSync(file)
    ? JSON.parse(Fs.readFileSync(file, "utf8")).files
    : null
}

/**
 * Writes a repository's manifest from the hashes of its standard files.
 *
 * @param {string} rootPath the repository root
 * @returns {Record<string, string>} the hashes written
 */
export function writeManifest(rootPath = RootPath) {
  const files = computeHashes(rootPath)

  Fs.writeFileSync(
    Path.join(rootPath, ManifestSubpath),
    `${JSON.stringify({ files }, null, 2)}\n`
  )
  return files
}

/**
 * Compares the expected hashes with the actual ones.
 *
 * @param {Record<string, string>} expected the manifest's hashes
 * @param {Record<string, string>} actual the recomputed hashes
 * @returns {{missing: string[], extra: string[], changed: string[]}} the differences
 */
export function diffHashes(expected, actual) {
  return {
    missing: Object.keys(expected).filter(file => !(file in actual)),
    extra: Object.keys(actual).filter(file => !(file in expected)),
    changed: Object.keys(expected).filter(
      file => file in actual && expected[file] !== actual[file]
    )
  }
}

/**
 * Whether a comparison found no difference.
 *
 * @param {{missing: string[], extra: string[], changed: string[]}} diff the comparison
 * @returns {boolean} true when nothing differs
 */
export function isCleanDiff(diff) {
  return Object.values(diff).every(files => files.length === 0)
}

/**
 * The lines that describe a comparison, one per differing file.
 *
 * @param {{missing: string[], extra: string[], changed: string[]}} diff the comparison
 * @returns {string[]} the lines
 */
export function describeDiff(diff) {
  return [
    ...diff.missing.map(file => `missing: ${file}`),
    ...diff.extra.map(file => `extra (not in the manifest): ${file}`),
    ...diff.changed.map(file => `changed: ${file}`)
  ]
}

/**
 * The libraries beside a repository: each directory of its parent whose
 * `package.json` names one of the libraries, the repository itself excluded.
 *
 * @param {string} rootPath the repository root
 * @returns {{name: string, path: string}[]} the siblings found
 */
export function listSiblings(rootPath = RootPath) {
  const parentPath = Path.dirname(rootPath),
    own = Fs.realpathSync(rootPath)

  return Fs.readdirSync(parentPath)
    .map(entry => Path.join(parentPath, entry))
    .filter(path => Fs.existsSync(Path.join(path, "package.json")))
    .filter(path => Fs.realpathSync(path) !== own)
    .map(path => ({
      path,
      name: JSON.parse(Fs.readFileSync(Path.join(path, "package.json"), "utf8"))
        .name
    }))
    .filter(sibling => LibraryNames.includes(sibling.name))
    .sort((left, right) => left.name.localeCompare(right.name))
}

/**
 * The newest tarball of a directory.
 *
 * @param {string} directory the directory, such as a library's `build/pack`
 * @returns {string | null} the tarball's path, or none
 */
export function findNewestTarball(directory) {
  const tarballs = Fs.existsSync(directory)
    ? Fs.readdirSync(directory)
        .filter(name => name.endsWith(".tgz"))
        .map(name => Path.join(directory, name))
    : []

  return (
    tarballs.sort(
      (left, right) => Fs.statSync(right).mtimeMs - Fs.statSync(left).mtimeMs
    )[0] ?? null
  )
}
