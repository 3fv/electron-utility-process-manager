/**
 * pnpm's install hooks: they link this repository's dependencies to the
 * sibling libraries checked out beside it.
 *
 * `LINK_SIBLING_PACKAGES` picks the mode:
 *
 * - unset: every dependency that is a sibling becomes `link:<its directory>`;
 * - `0`: nothing is rewritten, so dependencies resolve from the registry;
 * - `tarball`: a sibling becomes `file:<its newest build/pack/*.tgz>` when it
 *   has one, and is left alone otherwise.
 *
 * The hook never throws: an error is logged and the manifest stays as it was.
 */
/** The mode: `0`, `tarball`, or none for linking. */
const { LINK_SIBLING_PACKAGES: Mode = "" } = process.env,
  /** Node's path module. */
  Path = require("node:path"),
  /** Node's file system module. */
  Fs = require("node:fs"),
  /** The repository directory. */
  WorkPath = Path.dirname(module.filename),
  /** The directory that holds the sibling checkouts. */
  ParentPath = Path.resolve(WorkPath, ".."),
  /** The dependency fields the hook rewrites. */
  DependencyFields = ["dependencies", "devDependencies"]

/**
 * Whether a path names a directory; a path that cannot be read is none.
 *
 * @param {string} path the path to check
 * @returns {boolean} true for a directory
 */
function isDirectory(path) {
  try {
    return Fs.lstatSync(path).isDirectory()
  } catch {
    return false
  }
}

/**
 * The dependency specifier a sibling is rewritten to in the current mode.
 *
 * @param {string} siblingPath the sibling's directory
 * @returns {string | null} the specifier, or none to leave the dependency alone
 */
function createSpecifier(siblingPath) {
  if (Mode === "tarball") {
    const {
        findNewestTarball
      } = require("./scripts/standard/standard-files.mjs"),
      tarball = findNewestTarball(Path.join(siblingPath, "build", "pack"))

    return tarball ? `file:${tarball}` : null
  }
  return `link:${siblingPath}`
}

/**
 * The siblings beside this repository: the package name and directory of every
 * other directory that holds a `package.json`.
 *
 * @returns {Record<string, string>} each sibling's directory, by package name
 */
function findSiblings() {
  return Object.fromEntries(
    Fs.readdirSync(ParentPath)
      .map(name => Path.join(ParentPath, name))
      .filter(path => isDirectory(path) && path !== WorkPath)
      .filter(path => Fs.existsSync(Path.join(path, "package.json")))
      .flatMap(path => {
        try {
          return [[require(Path.join(path, "package.json")).name, path]]
        } catch (error) {
          console.error(`Failed to load package from ${path}: ${error.message}`)
          return []
        }
      })
  )
}

/**
 * pnpm's `readPackage` hook: points every dependency that is a sibling at the
 * sibling's checkout or tarball, as the mode says.
 *
 * @param {object} pkg the manifest pnpm read
 * @returns {object} the manifest with the rewrites
 */
function readPackage(pkg) {
  try {
    if (Mode === "0") {
      return pkg
    }
    const siblings = findSiblings()

    for (const field of DependencyFields) {
      for (const name of Object.keys(pkg[field] ?? {})) {
        const specifier = siblings[name]
          ? createSpecifier(siblings[name])
          : null

        if (specifier) {
          pkg[field][name] = specifier
        }
      }
    }
    return pkg
  } catch (error) {
    console.error(
      `.pnpmfile.cjs left ${pkg && pkg.name} unchanged: ${error.message}`
    )
    return pkg
  }
}

module.exports = {
  hooks: {
    readPackage
  }
}
