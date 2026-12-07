#!/usr/bin/env node
/**
 * Proves the published package works: cleans and builds, packs the tarball,
 * checks its file list, installs it into a throw-away consumer, loads every
 * `exports` entry under `require()` and `import()`, runs
 * `@arethetypeswrong/cli` on it, and type-checks a consumer file that imports
 * each entry under `nodenext` and `bundler` resolution.
 *
 * `scripts/pack-entries.json` (optional) maps a subpath to the kind of entry
 * it is: `node`, `electron-main`, `electron-utility` or `electron-renderer`;
 * only `node` entries load here, the Electron integration suite loads the rest.
 *
 * `scripts/pack-check.json` (optional) accepts known arethetypeswrong problems:
 * `{ "acceptedProblems": { "<attw rule name>": "<reason>" } }`. Every rule needs
 * a non-empty reason; the rules are passed to attw as `--ignore-rules` and
 * logged with their reasons.
 */
import { spawnSync } from "node:child_process"
import Fs from "node:fs"
import OS from "node:os"
import Path from "node:path"
import { expandSubpaths, readExports } from "./package-exports.mjs"
import { RootPath, findNewestTarball, listSiblings } from "./standard-files.mjs"

/** The tarball's allowed files, relative to the tarball. */
const AllowedPatterns = [
    /^package\/package\.json$/,
    /^package\/README\.md$/,
    /^package\/CHANGELOG\.md$/,
    /^package\/licen[sc]e[^/]*$/i,
    /^package\/lib\/cjs\//,
    /^package\/lib\/esm\//,
    /^package\/src\//
  ],
  /** The files no tarball holds, whatever the allow-list says. */
  DeniedPatterns = [
    /\/test\//,
    /\/__tests__\//,
    /\.test\./,
    /\.spec\./,
    /\.tsbuildinfo$/
  ],
  /** The subpath kinds that load under plain Node. */
  NodeKind = "node",
  /** The problems found, reported together at the end. */
  problems = []

/**
 * Runs a command and returns its result; output is kept unless asked for.
 *
 * @param {string} command the executable
 * @param {string[]} args the arguments
 * @param {string} cwd the working directory
 * @param {boolean} show whether the output goes to the terminal
 * @returns {{status: number, stdout: string, stderr: string}} the result
 */
function run(command, args, cwd, show = false) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: show ? ["ignore", "inherit", "inherit"] : "pipe",
    maxBuffer: 64 * 1024 * 1024
  })

  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? ""
  }
}

/**
 * Runs a step that must succeed, ending the run with its output when it fails.
 *
 * @param {string} label what the step does
 * @param {string} command the executable
 * @param {string[]} args the arguments
 * @param {string} cwd the working directory
 * @returns {string} the step's output
 */
function runStep(label, command, args, cwd = RootPath) {
  console.info(`pack:check: ${label}`)
  const { status, stdout, stderr } = run(command, args, cwd)

  if (status !== 0) {
    console.error(`pack:check: ${label} failed\n${stdout}${stderr}`)
    process.exit(1)
  }
  return stdout
}

/**
 * The tarball's files that the allow and deny lists reject.
 *
 * @param {string} tarball the tarball
 * @returns {string[]} one line per rejected file
 */
function checkTarballFiles(tarball) {
  const listing = runStep("listing the tarball", "tar", ["-tzf", tarball])
      .split("\n")
      .filter(file => file && !file.endsWith("/")),
    denied = listing.filter(file => DeniedPatterns.some(p => p.test(file))),
    unlisted = listing.filter(
      file => !denied.includes(file) && !AllowedPatterns.some(p => p.test(file))
    )

  return [
    ...denied.map(file => `denied file in the tarball: ${file}`),
    ...unlisted.map(file => `file outside the allow-list: ${file}`)
  ]
}

/**
 * The overrides that point the package's `@3fv/*` dependencies at a sibling's
 * newest tarball, where the sibling has one.
 *
 * @param {object} manifest the package.json content
 * @returns {Record<string, string>} the override, by dependency name
 */
function findSiblingOverrides(manifest) {
  const names = [
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.peerDependencies ?? {}),
    ...Object.keys(manifest.optionalDependencies ?? {})
  ].filter(name => name.startsWith("@3fv/"))

  return Object.fromEntries(
    listSiblings()
      .filter(sibling => names.includes(sibling.name))
      .map(sibling => [
        sibling.name,
        findNewestTarball(Path.join(sibling.path, "build", "pack"))
      ])
      .filter(([, tarball]) => tarball)
      .map(([name, tarball]) => [name, `file:${tarball}`])
  )
}

/**
 * The consumer's pnpm workspace file.
 *
 * @param {Record<string, string>} overrides the dependency overrides
 * @returns {string} the YAML
 */
function formatWorkspaceFile(overrides) {
  const lines = Object.entries(overrides).map(
    ([name, target]) => `  ${JSON.stringify(name)}: ${JSON.stringify(target)}`
  )

  return [
    "minimumReleaseAge: 0",
    ...(lines.length ? ["overrides:", ...lines] : [])
  ].join("\n")
}

/**
 * The entries to load: each subpath of the exports map, wildcards expanded,
 * with the kind the repository's `pack-entries.json` gives it.
 *
 * @param {object} manifest the package.json content
 * @param {string} packagePath the installed package directory
 * @returns {{specifier: string, subpath: string, kind: string}[]} the entries
 */
function listEntries(manifest, packagePath) {
  const entriesFile = Path.join(RootPath, "scripts", "pack-entries.json"),
    kinds = Fs.existsSync(entriesFile)
      ? JSON.parse(Fs.readFileSync(entriesFile, "utf8"))
      : {}

  return expandSubpaths(readExports(manifest), packagePath, [
    "require",
    "default"
  ])
    .filter(({ subpath }) => !subpath.endsWith(".json"))
    .map(({ subpath, pattern }) => ({
      subpath,
      specifier: `${manifest.name}${subpath.slice(1)}`,
      kind: kinds[subpath] ?? kinds[pattern] ?? NodeKind
    }))
}

/**
 * Loads every node entry under `require()` and `import()` in the consumer.
 *
 * @param {{specifier: string, kind: string}[]} entries the entries
 * @param {string} consumerPath the consumer directory
 * @returns {string[]} the failures
 */
function loadEntries(entries, consumerPath) {
  const loadable = entries.filter(entry => entry.kind === NodeKind)

  entries
    .filter(entry => entry.kind !== NodeKind)
    .forEach(entry =>
      console.info(
        `pack:check: ${entry.specifier} is ${entry.kind}: skipped here, the Electron integration suite loads it`
      )
    )
  Fs.writeFileSync(
    Path.join(consumerPath, "load.mjs"),
    [
      'import { createRequire } from "node:module"',
      "const require = createRequire(import.meta.url), failures = []",
      `for (const specifier of ${JSON.stringify(loadable.map(e => e.specifier))}) {`,
      "  try { require(specifier) } catch (error) { failures.push(`require(${specifier}): ${error.message}`) }",
      "  try { await import(specifier) } catch (error) { failures.push(`import(${specifier}): ${error.message}`) }",
      "}",
      "console.log(JSON.stringify(failures))"
    ].join("\n")
  )
  const { status, stdout, stderr } = run("node", ["load.mjs"], consumerPath)

  return status === 0 ? JSON.parse(stdout) : [`loading crashed: ${stderr}`]
}

/**
 * Type-checks a consumer file that imports every entry, under both module
 * resolutions.
 *
 * @param {string[]} specifiers the entries' specifiers
 * @param {string} consumerPath the consumer directory
 * @returns {string[]} the failures
 */
function typeCheckEntries(specifiers, consumerPath) {
  const body = specifiers
      .map(
        (specifier, index) =>
          `import * as Entry${index} from ${JSON.stringify(specifier)}\nvoid Entry${index}`
      )
      .join("\n"),
    typesPath = Path.join(RootPath, "node_modules", "@types"),
    tsc = Path.join(RootPath, "node_modules", "typescript", "bin", "tsc"),
    runs = [
      {
        name: "nodenext",
        module: "nodenext",
        resolution: "nodenext",
        files: ["consumer.mts", "consumer.cts"]
      },
      {
        name: "bundler",
        module: "esnext",
        resolution: "bundler",
        files: ["consumer.mts"]
      }
    ]

  Fs.writeFileSync(
    Path.join(consumerPath, "consumer.mts"),
    `${body}\nexport {}\n`
  )
  Fs.writeFileSync(
    Path.join(consumerPath, "consumer.cts"),
    `${body}\nexport {}\n`
  )
  return runs.flatMap(config => {
    Fs.writeFileSync(
      Path.join(consumerPath, `tsconfig.${config.name}.json`),
      JSON.stringify({
        compilerOptions: {
          module: config.module,
          moduleResolution: config.resolution,
          target: "es2022",
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          typeRoots: [typesPath],
          types: Fs.existsSync(Path.join(typesPath, "node")) ? ["node"] : []
        },
        files: config.files
      })
    )
    const { status, stdout } = run(
      process.execPath,
      [tsc, "-p", `tsconfig.${config.name}.json`],
      consumerPath
    )

    return status === 0 ? [] : [`type-check under ${config.name}:\n${stdout}`]
  })
}

/**
 * Checks the packed tarball in a throw-away consumer.
 *
 * @param {string} tarball the tarball
 * @param {object} manifest the package.json content
 * @returns {string[]} the failures
 */
function checkConsumer(tarball, manifest) {
  const consumerPath = Fs.mkdtempSync(Path.join(OS.tmpdir(), "pack-check-"))

  try {
    Fs.writeFileSync(
      Path.join(consumerPath, "package.json"),
      JSON.stringify({
        name: "pack-check-consumer",
        private: true,
        dependencies: { [manifest.name]: `file:${tarball}` }
      })
    )
    Fs.writeFileSync(
      Path.join(consumerPath, "pnpm-workspace.yaml"),
      `${formatWorkspaceFile(findSiblingOverrides(manifest))}\n`
    )
    runStep("installing into a consumer", "pnpm", ["install"], consumerPath)
    const entries = listEntries(
      manifest,
      Path.join(consumerPath, "node_modules", manifest.name)
    )

    console.info(
      `pack:check: ${entries.length} entries: ${entries.map(e => e.subpath).join(" ")}`
    )
    return [
      ...loadEntries(entries, consumerPath),
      ...typeCheckEntries(
        entries.map(entry => entry.specifier),
        consumerPath
      )
    ]
  } finally {
    Fs.rmSync(consumerPath, { recursive: true, force: true })
  }
}

runStep("pnpm run clean", "pnpm", ["run", "clean"])
runStep("pnpm run build", "pnpm", ["run", "build"])
runStep("packing", "pnpm", ["pack", "--pack-destination", "build/pack"])

/** The package.json content. */
const manifest = JSON.parse(
    Fs.readFileSync(Path.join(RootPath, "package.json"), "utf8")
  ),
  /** The tarball just packed. */
  tarball = findNewestTarball(Path.join(RootPath, "build", "pack"))

problems.push(...checkTarballFiles(tarball))
problems.push(...checkConsumer(tarball, manifest))

/**
 * The arethetypeswrong rules the repository accepts, from `pack-check.json`.
 *
 * @returns {string[]} the rule names; ends the run when a reason is missing
 */
function readAcceptedRules() {
  const acceptFile = Path.join(RootPath, "scripts", "pack-check.json")

  if (!Fs.existsSync(acceptFile)) {
    return []
  }
  const { acceptedProblems: accepted = {} } = JSON.parse(
      Fs.readFileSync(acceptFile, "utf8")
    ),
    missing = Object.keys(accepted).filter(
      rule => typeof accepted[rule] !== "string" || !accepted[rule].trim()
    )

  if (missing.length > 0) {
    console.error(
      `pack:check: scripts/pack-check.json needs a reason for: ${missing.join(", ")}`
    )
    process.exit(1)
  }
  Object.entries(accepted).forEach(([rule, reason]) =>
    console.info(`pack:check: accepted attw rule ${rule}: ${reason}`)
  )
  return Object.keys(accepted)
}

console.info("pack:check: arethetypeswrong")
/** The arethetypeswrong rules to ignore. */
const acceptedRules = readAcceptedRules(),
  /** The arethetypeswrong result for the tarball. */
  attw = run(
    Path.join(RootPath, "node_modules", ".bin", "attw"),
    [
      tarball,
      "--profile",
      "node16",
      ...(acceptedRules.length ? ["--ignore-rules", ...acceptedRules] : [])
    ],
    RootPath
  )

console.info(attw.stdout)
if (attw.status !== 0) {
  problems.push(
    `arethetypeswrong reported problems:\n${attw.stdout}${attw.stderr}`
  )
}

if (problems.length > 0) {
  console.error(`pack:check: ${problems.length} problem(s)`)
  problems.forEach(problem => console.error(`  ${problem}`))
  process.exit(1)
}
console.info(`pack:check: ${Path.basename(tarball)} passed`)
