#!/usr/bin/env node
/**
 * Run in the canonical repository: regenerates its `manifest.json`, then copies
 * every standard file and the manifest into each sibling library, and removes
 * the sibling's files in the directories the standard owns that are not in the
 * set. `--manifest-only` regenerates the manifest and copies nothing.
 */
import Fs from "node:fs"
import Path from "node:path"
import {
  ManifestSubpath,
  OwnedDirectorySubpaths,
  RootPath,
  hashFile,
  listSiblings,
  listStandardFiles,
  writeManifest
} from "./standard-files.mjs"

/**
 * Copies one file into a sibling when its content differs.
 *
 * @param {string} subpath the file, relative to both roots
 * @param {string} siblingPath the sibling's root
 * @returns {string | null} the change made, or none
 */
function copyFile(subpath, siblingPath) {
  const source = Path.join(RootPath, subpath),
    target = Path.join(siblingPath, subpath),
    exists = Fs.existsSync(target)

  if (exists && hashFile(target) === hashFile(source)) {
    return null
  }
  Fs.mkdirSync(Path.dirname(target), { recursive: true })
  Fs.copyFileSync(source, target)
  return `${exists ? "updated" : "added"}: ${subpath}`
}

/**
 * Removes the files of the standard-owned directories that are not in the set.
 *
 * @param {Set<string>} wanted the files the sibling is to hold
 * @param {string} siblingPath the sibling's root
 * @returns {string[]} the changes made
 */
function removeStrayFiles(wanted, siblingPath) {
  return OwnedDirectorySubpaths.flatMap(directory =>
    Fs.globSync(`${directory}/**`, { cwd: siblingPath })
      .map(file => file.split(Path.sep).join("/"))
      .filter(
        file =>
          !wanted.has(file) &&
          Fs.statSync(Path.join(siblingPath, file)).isFile()
      )
      .map(file => {
        Fs.rmSync(Path.join(siblingPath, file))
        return `removed: ${file}`
      })
  )
}

/** The hashes the regenerated manifest records. */
const files = writeManifest(),
  /** What every sibling receives: the standard files and the manifest. */
  subpaths = [...listStandardFiles(), ManifestSubpath]

console.info(`manifest: ${Object.keys(files).length} standard files`)

if (process.argv.includes("--manifest-only")) {
  process.exit(0)
}

/** The files a sibling is to hold in the standard-owned directories. */
const wanted = new Set(subpaths)

for (const sibling of listSiblings()) {
  /** What changed in the sibling. */
  const changes = [
    ...subpaths.map(subpath => copyFile(subpath, sibling.path)),
    ...removeStrayFiles(wanted, sibling.path)
  ].filter(Boolean)

  console.info(`${sibling.name} (${sibling.path})`)
  console.info(
    changes.length ? changes.map(c => `  ${c}`).join("\n") : "  up to date"
  )
}
