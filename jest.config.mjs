// =============================================================================
// The library standard's Jest configuration: identical in every library that
// follows the standard (STYLE.md, AGENTS.md "Commands").
//
//  - Tests live in `tests/` and import the package by its name, so they run
//    against the build (`lib/cjs`), which runs untransformed.
//  - Coverage is collected on the executed `lib/cjs/**/*.js` and remapped to
//    `src/**/*.ts` through the emitted source maps; `test:coverage` runs the
//    `unit` project alone, so the threshold measures the unit tests.
//  - Tests that need CommonJS-only features (module mocks, `isolateModules`,
//    `require`, `__dirname`) live under a `cjs/` folder; the `esm` project,
//    which runs the unit tests against the ESM build, skips them.
// =============================================================================
import Fs from "node:fs"
import Path from "node:path"

/** The repository root. */
const RootPath = import.meta.dirname,
  /** The test folders that hold a project of their own rather than unit tests. */
  NonUnitTestPatterns = [
    "<rootDir>/tests/lint/",
    "<rootDir>/tests/standard/",
    "<rootDir>/tests/integration/",
    "<rootDir>/tests/network/"
  ],
  /** Files Jest never transforms: dependencies and the build under test. */
  UntransformedPatterns = ["/node_modules/", "<rootDir>/lib/"],
  /**
   * Where Jest never looks for modules: `build/` holds generated output, among
   * it the published package `api:check` unpacks, whose name is this one's.
   */
  IgnoredModulePathPatterns = ["<rootDir>/build/"],
  /** The test files swc transforms: TypeScript sources. */
  TypeScriptFilePattern = "^.+\\.tsx?$",
  /**
   * The `transform` of a project: swc compiles a TypeScript test file to the
   * given module format.
   */
  createSwcTransform = moduleType => ({
    [TypeScriptFilePattern]: [
      "@swc/jest",
      {
        swcrc: false,
        jsc: {
          // Class names stay as written: swc would rename a class whose name
          // another scope of the file reuses, and tests read `Class.name`.
          keepClassNames: true,
          parser: { syntax: "typescript", decorators: true },
          transform: { legacyDecorator: true, decoratorMetadata: true },
          target: "es2022"
        },
        module: { type: moduleType },
        sourceMaps: "inline"
      }
    ]
  }),
  /** The settings every project shares. */
  ProjectDefaults = {
    rootDir: RootPath,
    testEnvironment: "node",
    injectGlobals: false,
    modulePathIgnorePatterns: IgnoredModulePathPatterns,
    transformIgnorePatterns: UntransformedPatterns
  },
  /** The unit tests, against the CommonJS build. */
  UnitProject = {
    ...ProjectDefaults,
    displayName: "unit",
    testMatch: [
      "<rootDir>/tests/**/*.test.ts",
      "<rootDir>/tests/generated/**/*.test.ts"
    ],
    testPathIgnorePatterns: ["/node_modules/", ...NonUnitTestPatterns],
    transform: createSwcTransform("commonjs")
  },
  /** The unit tests outside `cjs/` folders, against the ESM build. */
  ESMProject = {
    ...ProjectDefaults,
    displayName: "esm",
    testMatch: UnitProject.testMatch,
    testPathIgnorePatterns: ["/node_modules/", ...NonUnitTestPatterns, "/cjs/"],
    // external-value: Jest's option name
    extensionsToTreatAsEsm: [".ts"],
    transform: createSwcTransform("es6")
  },
  /** The tests of the lint rules: native ESM `.mjs` files. */
  LintProject = {
    ...ProjectDefaults,
    displayName: "lint",
    testMatch: ["<rootDir>/tests/lint/**/*.test.mjs"],
    transform: {}
  },
  /** The checks that the repository follows the standard. */
  StandardProject = {
    ...ProjectDefaults,
    displayName: "standard",
    testMatch: ["<rootDir>/tests/standard/**/*.test.ts"],
    transform: createSwcTransform("commonjs")
  },
  /** A project for a test folder the repository may hold, by folder name. */
  createFolderProject = name => ({
    ...ProjectDefaults,
    displayName: name,
    testMatch: [`<rootDir>/tests/${name}/**/*.test.ts`],
    transform: createSwcTransform("commonjs")
  }),
  /** The optional projects: Electron integration and network checks. */
  OptionalProjectNames = ["integration", "network"],
  /**
   * A line of a compiled CommonJS module that is no code of the source: the
   * strict-mode directive, the `__esModule` marker and the source map comment.
   */
  PreambleLinePattern =
    /^\s*(?:"use strict";|Object\.defineProperty\(exports, "__esModule", \{ value: true \}\);|\/\/# sourceMappingURL=\S+)?\s*$/,
  /**
   * The compiled modules of type-only sources: they hold nothing but the
   * preamble, so there is no code of theirs to cover. Every other module is
   * collected; `tests/standard` checks that this list holds empty modules only.
   */
  EmptyModuleFiles = Fs.globSync("lib/cjs/**/*.js", { cwd: RootPath }).filter(
    file =>
      Fs.readFileSync(Path.join(RootPath, file), "utf8")
        .split("\n")
        .every(line => PreambleLinePattern.test(line))
  )

export default {
  projects: [
    UnitProject,
    ESMProject,
    LintProject,
    StandardProject,
    ...OptionalProjectNames.filter(name =>
      Fs.existsSync(Path.join(RootPath, "tests", name))
    ).map(createFolderProject)
  ],
  collectCoverageFrom: [
    "lib/cjs/**/*.js",
    ...EmptyModuleFiles.map(file => `!${file}`)
  ],
  coverageProvider: "v8",
  // external-value: Jest's option name
  coverageDirectory: "coverage",
  coverageReporters: ["text-summary", "json-summary", "lcov"],
  coverageThreshold: {
    global: { statements: 100, branches: 100, functions: 100, lines: 100 }
  }
}
