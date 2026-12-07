/**
 * Reads a package's `exports` map: its subpaths, with each wildcard expanded
 * to the files the package holds. Shared by `pack-check.mjs` and `api.mjs`.
 */
import Fs from "node:fs"
import Path from "node:path"

/**
 * Every string target of an `exports` value, depth first.
 *
 * @param {object | string} value a subpath's value
 * @returns {string[]} the targets
 */
export function collectTargets(value) {
  return typeof value === "string"
    ? [value]
    : Object.values(value ?? {}).flatMap(collectTargets)
}

/**
 * The target of a condition path (`require`, `import`, `types`) inside a
 * subpath's value; a plain `default` or string target is the fallback.
 *
 * @param {object | string} value a subpath's value
 * @param {string[]} conditions the conditions to prefer, outermost first
 * @returns {string | null} the target, or none
 */
export function pickTarget(value, conditions) {
  if (typeof value === "string") {
    return value
  }
  const [first, ...rest] = conditions,
    branch = value?.[first] ?? value?.default

  return branch ? pickTarget(branch, rest.length ? rest : ["default"]) : null
}

/**
 * The `exports` map of a manifest, with the root shorthand and the absent map
 * of an older package turned into subpaths.
 *
 * @param {object} manifest the package.json content
 * @returns {Record<string, object | string>} the subpaths
 */
export function readExports(manifest) {
  const { exports: map, main, module: moduleFile, types, typings } = manifest

  if (!map) {
    // external-value: the root subpath of an exports map
    return { ".": { types: types ?? typings, default: main ?? moduleFile } }
  }
  return typeof map === "string" || !Object.keys(map)[0].startsWith(".")
    ? // external-value: the root subpath of an exports map
      { ".": map }
    : map
}

/**
 * The subpaths of an exports map with each wildcard expanded to the files that
 * match its target in the package directory.
 *
 * @param {Record<string, object | string>} map the exports map
 * @param {string} packagePath the package directory
 * @param {string[]} conditions the conditions that pick the target
 * @returns {{subpath: string, pattern: string}[]} each subpath and the key it came from
 */
export function expandSubpaths(map, packagePath, conditions) {
  return Object.entries(map).flatMap(([key, value]) => {
    if (!key.includes("*")) {
      return [{ subpath: key, pattern: key }]
    }
    const target = pickTarget(value, conditions) ?? collectTargets(value)[0],
      [head, tail] = target.split("*"),
      directory = Path.join(packagePath, Path.dirname(`${head}x`))

    return Fs.existsSync(directory)
      ? Fs.globSync("**/*", { cwd: directory })
          .map(file => file.split(Path.sep).join("/"))
          .map(file => `${Path.posix.dirname(`${head}x`)}/${file}`)
          .filter(file => file.startsWith(head) && file.endsWith(tail))
          .map(file => file.slice(head.length, file.length - tail.length))
          .filter(name => !name.includes(".") || tail.length === 0)
          .sort()
          .map(name => ({ subpath: key.replace("*", name), pattern: key }))
      : []
  })
}
