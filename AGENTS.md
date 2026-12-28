# AGENTS.md — @3fv/electron-utility-process-manager

`@3fv/electron-utility-process-manager` manages `Electron.utilityProcess`
services: a main-process service manager (`./main`), a utility-process entry
(`./node`), a renderer client (`./renderer`) and the shared message types and
clients (`.`). It depends on `@3fv/guard`, `@3fv/deferred`, `@3fv/prelude-ts`
and `ts-pattern`, and has `electron` as a peer dependency. It is consumed by
Electron applications, and `examples/` holds runnable sample apps.

**Layering.** A library never gains a runtime dependency on a library above it.
guard depends on `lodash`; deferred and prelude-ts depend on guard; ditsy,
logger-proxy and electron-utility-process-manager depend on guard, deferred and
prelude-ts. guard, deferred and prelude-ts never depend on dependents of
prelude-ts, on `ts-pattern` or on `@3fv/logger-proxy`.

## Layout

| Path        | Contents                                                                                                                                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/`      | Hand-written sources. `index.ts` is the barrel; `exports` publishes the root, `./main`, `./node` and `./renderer`.                                                                                                                                      |
| `examples/` | Two sample Electron applications (a private workspace package): `simple` is untyped, `complex` is fully typed; `common/` holds what both share. Compiled to `examples/lib-examples/` (ignored).                                                         |
| `tests/`    | Tests, named `<Subject>.test.ts`, importing the package by name. Subfolders: `helpers/`, `cjs/` (tests that mock `electron` or reload modules), `integration/` (real Electron processes, `.cjs` fixtures under `fixtures/`), `lint/` (lint-rule tests). |
| `scripts/`  | `build.mjs`, `clean.mjs`, `check-lockfile-links.mjs`, `run-example.mjs` (runs an example), `lint/` (this repository's ESLint rules).                                                                                                                    |
| `lib/`      | Build output: `lib/cjs` and `lib/esm`. Never edited, never imported by sources.                                                                                                                                                                         |
| `build/`    | tsbuildinfo and other build work files.                                                                                                                                                                                                                 |
| `coverage/` | Coverage reports.                                                                                                                                                                                                                                       |

Generated files never live under `src/`.

## Commands

| Script                    | What it does                                                                                                     |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `pnpm build`              | Builds `lib/cjs` and `lib/esm`.                                                                                  |
| `pnpm build:watch`        | Rebuilds on change.                                                                                              |
| `pnpm clean`              | Removes build output and coverage.                                                                               |
| `pnpm typecheck`          | Type-checks the sources, the tests and the examples.                                                             |
| `pnpm lint`               | ESLint with zero warnings allowed.                                                                               |
| `pnpm lint:fix`           | ESLint with autofix.                                                                                             |
| `pnpm format`             | Prettier write.                                                                                                  |
| `pnpm format:check`       | Prettier check.                                                                                                  |
| `pnpm test`               | Clean, build, then run the `unit`, `esm` and `lint` Jest projects.                                               |
| `pnpm test:jest`          | Runs Jest against the existing build.                                                                            |
| `pnpm test:coverage`      | Clean, build, then unit coverage and the other projects.                                                         |
| `pnpm test:jest:coverage` | Unit project with the 100% coverage thresholds.                                                                  |
| `pnpm test:integration`   | Runs the Electron integration project on its own, without coverage; it needs a display (`xvfb-run -a` on Linux). |
| `pnpm build:examples`     | Compiles the examples against the build.                                                                         |
| `pnpm example`            | Runs a built example in Electron: `--example=<simple\|complex>`, `--break`.                                      |
| `pnpm example:smoke`      | Runs both examples headless once; each exits 0 when its renderer got an answer.                                  |
| `pnpm test:jest:other`    | The `esm` and `lint` Jest projects.                                                                              |
| `pnpm test:watch`         | Jest watch mode.                                                                                                 |
| `pnpm dev`                | Build watch and test watch together.                                                                             |
| `pnpm lockfile:verify`    | Fails when the lockfile holds a link outside the repository.                                                     |
| `pnpm check`              | The full gate: format, lint, build, typecheck, coverage and integration.                                         |
| `pnpm release`            | Dispatches the release workflow with a patch bump.                                                               |
| `pnpm release:minor`      | Dispatches the release workflow with a minor bump.                                                               |
| `pnpm release:major`      | Dispatches the release workflow with a major bump.                                                               |

## Conventions

[STYLE.md](STYLE.md) is binding here. Lint (`pnpm lint`) and format
(`pnpm format:check`) run with zero warnings. Coverage is 100% of statements,
branches, functions and lines, with no coverage-ignore comments. Tests import
the package by its name, never `src/`.

The other `@3fv` libraries aim to read the same way, so a change worth making
here is usually worth carrying across — by hand, when you decide to. This
repository owns its own copy of everything; nothing hash-checks, pins or syncs
it.

## What "done" means

`pnpm check` passes. Nothing less, and no step of it is skipped or bypassed.

## Dependency policy

- Every dependency is at its latest version.
- TypeScript is held at 6.0.x: typescript-eslint and typedoc do not support 7
  yet, and the lint rules use the TypeScript JS API.
- `pnpm-workspace.yaml` sets `minimumReleaseAge: 0`, and never
  `minimumReleaseAgeExclude`.
- Lockfiles are never edited by hand; pnpm writes them.
- Dev dependencies are not removed without the owner's direction.

## Lockfiles

`.pnpmfile.cjs` is the whole of it. It reads the directories one level above
this one, and any dependency whose name matches a `package.json` found there
becomes `link:<that directory>`. It knows no package names: whatever is checked
out beside this repository is what a local install builds against.

Those `link:` specifiers reach `pnpm-lock.yaml` too, and a lockfile naming a
path on one machine installs nowhere else, so the committed lockfile must not
carry one. `pnpm lockfile:verify` reads the **staged** lockfile and fails when
it does; the husky pre-commit hook runs it, so a commit cannot take one. A
reference that stays inside the repository is fine, which is how the `examples`
workspace depends on this package.

Write the lockfile for a commit with `SKIP_LOCAL=1`, which leaves every
dependency alone:

    SKIP_LOCAL=1 pnpm install --lockfile-only --force

Use that, never `--ignore-pnpmfile`. The hook still runs under `SKIP_LOCAL`, so
pnpm still records this file's checksum in the lockfile; `--ignore-pnpmfile`
drops the field and `pnpm install --frozen-lockfile` then fails with
`ERR_PNPM_LOCKFILE_CONFIG_MISMATCH`. A plain `pnpm install` afterwards puts the
links back.

## Releasing

`pnpm release` (patch), `pnpm release:minor` and `pnpm release:major` dispatch
the release workflow (`.github/workflows/release.yml`). The workflow runs
`pnpm check` before it bumps the version. A breaking change needs a major bump
(in `0.x`, a minor bump) and a `CHANGELOG.md` entry with migration guidance.
