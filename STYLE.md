# TypeScript Style Guide — @3fv libraries

The conventions of the `@3fv` libraries: `@3fv/guard`, `@3fv/deferred`,
`@3fv/prelude-ts`, `@3fv/ditsy`, `@3fv/logger-proxy` and
`@3fv/electron-utility-process-manager`. This file is identical in every
library; it is changed only in the canonical repository and synced to the
others, and `pnpm standard:verify` fails when a copy differs.

`pnpm lint` (`eslint.config.mjs`) enforces the rules a tool can decide over
every TypeScript and JavaScript source file of the repository: sources, tests,
declaration files, configurations and `scripts/`. Only dependencies, build and
generated output and agent tool state are ignored. Lint runs with zero warnings
and inline suppression comments have no effect: a site that a rule bans keeps
the construct only through the explained-ban markers below.

A library is consumed by other people's code, so two things weigh more here than
in an application: the public API is a contract (see "Public API" and "Breaking
changes"), and a package never depends on a library above it in the layering.

---

## Layering and Dependency-Bound Idioms

The libraries form layers. A library never gains a runtime dependency on a
library above it:

1. `@3fv/guard` depends on `lodash` only.
2. `@3fv/deferred` and `@3fv/prelude-ts` depend on `@3fv/guard`.
3. `@3fv/ditsy`, `@3fv/logger-proxy` and `@3fv/electron-utility-process-manager`
   depend on `@3fv/guard`, `@3fv/deferred` and `@3fv/prelude-ts`.

`@3fv/guard`, `@3fv/deferred` and `@3fv/prelude-ts` never depend on a dependent
of prelude-ts, on `ts-pattern` or on `@3fv/logger-proxy`.

Several idioms in this guide name a library. **Such an idiom applies only where
the package already depends on that library.** A package below it writes the
plain-language equivalent, and never adds a dependency to reach the idiom:

| Idiom                                   | Applies where the package depends on | Plain equivalent below it                                                          |
| --------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------- |
| `match()` from `ts-pattern`             | `ts-pattern`                         | early returns, a conditional expression, a lookup table                            |
| `asOption()`, `Option`, `Future`        | `@3fv/prelude-ts`                    | early returns, a named helper, `async`/`await`                                     |
| `Either` for error handling             | `@3fv/prelude-ts`                    | `try`/`catch` that throws `new Error(message, { cause })`                          |
| `Deferred.useCallback`                  | `@3fv/deferred`                      | a promise primitive marked `// promise-primitive: <reason>`                        |
| per-file `log` from `@3fv/logger-proxy` | `@3fv/logger-proxy`                  | no logging; a console write marked `// console-primitive: <reason>` only by design |
| `defaults` from `lodash`                | `lodash`                             | destructuring defaults in the parameter or the first statement                     |
| `identity` and other lodash functions   | `lodash`                             | a named identity function declared in the module                                   |
| `isNil` / `isDefined` from `@3fv/guard` | `@3fv/guard` (its own definitions)   | the guard package defines them; every other package imports them                   |

`switch` and `else if` are banned everywhere, with or without those libraries:
use early returns, a lookup, or `match()` where it is available.

---

## Public API

The public API of a library is its `package.json` `exports` map. A wildcard
subpath export (`"./*"`) publishes every file it matches, so the file name of
every module under a wildcard export is part of the API: **renaming or moving a
file under a wildcard export is a breaking change**, even when no symbol is
renamed.

- Consumers import from the package root or from a published subpath, never from
  a path that only exists in the repository layout (see "No `src/` traversal in
  `import` / `export` — EVER").
- A symbol is public when a barrel re-exports it. Adding a symbol to a barrel is
  a minor change; removing or renaming one is breaking.
- `pnpm api:check` compares the published surface with the committed snapshot;
  `pnpm api:snapshot` updates it, and the change appears in the diff for review.
- `pnpm pack:check` verifies that the packed tarball contains what `exports`
  promises and that the types resolve for both `import` and `require`. A known
  arethetypeswrong problem is accepted, with a reason, in
  `scripts/pack-check.json`: `{ "acceptedProblems": { "<rule>": "<reason>" } }`.

---

## Breaking changes

Every breaking change (a removed or renamed export or file under a wildcard
export, a changed signature, a changed runtime behavior a consumer can observe,
a raised minimum Node or TypeScript version) gets an entry in `CHANGELOG.md`
with migration guidance: what changed, the old form and the new form.

- A breaking change ships in a major version (in `0.x`, a minor version).
- No compatibility aliases, no deprecated re-exports, no old-format fallbacks
  kept to soften a break: the old name is removed and the changelog says how to
  migrate. A deprecated export is a second API to maintain and test.
- A change that is not breaking still gets a changelog line when a consumer
  would notice it.

---

## `null` and `undefined`

Where the choice is ours, `null` means "no value" and `undefined` means "never
given": a function that looks and finds nothing returns `null`, a slot cleared
on purpose holds `null`, and `null` survives `JSON.stringify` where an
`undefined` property is dropped. `undefined` stays where the language or a
dependency requires it: `?` optional parameters and properties, `Promise<void>`,
and values a third-party API hands back.

`strictNullChecks` is **off** in these libraries, so the compiler treats `T`,
`T | null` and `T | undefined` as one type. A union that the compiler does not
enforce is noise, hence:

- No `| null` / `| undefined` union on a return type or field: write the plain
  type (`BanNullUnionReturn`); callers guard with `isNil` / `isDefined`.
- No `?? null` coalescing "to normalize" a value: return it as it is.
- An explicit `null` is written only where it carries meaning at run time,
  chiefly a value that is serialized.

---

## Tests

- Tests live in `tests/`, never beside the sources. A test file is named after
  its subject: `<Subject>.test.ts` (`Guards.test.ts`, `Deferred.test.ts`); the
  tests of the lint rules are `<rule-name>-rule.test.mjs` under `tests/lint/`.
- A test imports the package **by its name**
  (`import { isString } from "@3fv/guard"`), exactly as a consumer does, and
  runs against the build output (`lib/cjs`, with coverage mapped back to
  `src/`). The test configuration compiles `tests/` only, never `src/` a second
  time (see "No `src/` traversal in `import` / `export` — EVER").
- Test helpers live in `tests/helpers/`, fixtures in `tests/fixtures/`, the
  conformance tests of the shared standard in `tests/standard/`.
- A test that mocks a module lives under a `cjs/` folder of `tests/`. It calls
  `jest.mock(...)` first and only then `require()`s the module under test; never
  rely on `jest.mock` being hoisted above `import` statements. The transform
  (swc) does not hoist a `jest.mock` whose `jest` comes from `@jest/globals`,
  and tests import `jest` from `@jest/globals` because `injectGlobals` is off.
- Tests that use `jest.isolateModules`, `require`, `__dirname` or `__filename`
  also live under `cjs/`; the `esm` Jest project skips `cjs/` folders.
- Class names survive the test transform (swc `keepClassNames`), so a test may
  read `Class.name`.
- Generated tests live in `tests/generated/`, are produced by `pnpm generate`
  and are not tracked.
- Coverage is 100% of statements, branches, functions and lines, with no
  coverage-ignore comments: a branch that cannot be reached is deleted, not
  excluded.
- A test asserts behavior a consumer observes; it never reaches a private member
  to make a line count.

---

## Pattern Matching with `ts-pattern`

In a package that depends on
[`ts-pattern`](https://github.com/gvergnaud/ts-pattern), use it for exhaustive,
expression-oriented branching — especially when mapping a discriminated value to
a result. A package that does not depend on it uses early returns and lookups;
the rules below that name `match()` then read as "an expression, not a statement
chain".

### Prefer `match()` over `switch` always

When a block of logic selects one of several paths and returns a value, use
`match()` as an expression:

```ts
import { match } from "ts-pattern"

const config = await match(command)
  .with(Command.create, async () => createConfig())
  .otherwise(() => loadConfig())
```

**Key conventions:**

- **Expression position.** Assign the result of `match()` directly to a `const`.
  This makes it clear the match is producing a value, not performing side
  effects across scattered branches.
- **`.with()` for known variants.** Each `.with()` arm handles one known case
  (enum member, literal, or structural pattern). Keep each arm focused — if it
  grows beyond ~15 lines, extract a helper function.
- **`.otherwise()` as default.** Use `.otherwise()` for the fallback path. This
  replaces `default:` in a `switch`; `.exhaustive()` guarantees at the type
  level that every case is handled.
- **Async arms.** `match(...).with(X, async () => ...)` returns a `Promise` —
  `await` the whole expression.

Without `ts-pattern`, the same selection is a lookup keyed by the enum, or early
returns:

```ts
const Labels: Record<State, string> = {
  [State.RUNNING]: "running",
  [State.NOT_RUNNING]: "not running"
}
const label = Labels[state]
```

### Type-pattern matching with `P`

Import `P` alongside `match` for primitive-type and shape matching. `P.*`
patterns narrow the value AND branch in one expression — no separate `typeof` /
`isNumber` / `isString` guard chain needed.

```ts
import { match, P } from "ts-pattern"

const describe = (raw: unknown): string =>
  match(raw)
    .with(P.number, n => `number ${n}`)
    .with(P.string, s => `string ${s}`)
    .otherwise(() => "other")
```

**Use `P.*` instead of:**

| Don't                                                     | Do                                                 |
| --------------------------------------------------------- | -------------------------------------------------- |
| `typeof v === "string"`                                   | `match(v).with(P.string, ...)`                     |
| `if (isNumber(v)) ... else if (isString(v)) ...`          | `match(v).with(P.number, ...).with(P.string, ...)` |
| `Array.isArray(v) && v.every(x => typeof x === "string")` | `match(v).with(P.array(P.string), ...)`            |
| `v === null \|\| v === undefined`                         | `match(v).with(P.nullish, ...)`                    |

**Common `P` patterns:**

- Primitives: `P.number`, `P.string`, `P.boolean`, `P.bigint`, `P.symbol`; a
  function is matched with `P.when(isFunction)` (`@3fv/guard`)
- Nullable: `P.nullish` (null OR undefined), `P.optional(P.string)` (string |
  undefined)
- Containers: `P.array(P.string)`, `P.set(P.number)`,
  `P.map(P.string, P.number)`
- Combinators: `P.union(P.number, P.string)`, `P.intersection(...)`,
  `P.not(P.nullish)`
- Custom: `P.when(predicate)` — escape hatch for non-`P` checks; prefer `P.*`
  whenever possible

**When NOT to use `P.*`:** standalone type-guard contexts that aren't in match
position. For an early return like `if (!isString(name)) throw`, use `isString`
from `@3fv/guard` — `match()` shines when you are producing a value, not
narrowing for control flow.

### `match()` over `switch` always

| Situation                                              | Use                                               |
| ------------------------------------------------------ | ------------------------------------------------- |
| Branching produces a value                             | `match().with().otherwise()`                      |
| Type-narrowed branching (primitives / arrays / unions) | `match().with(P.number, ...).with(P.string, ...)` |
| Exhaustive check on a union/enum                       | `match().with().exhaustive()`                     |
| Side-effect dispatch (start, stop, destroy)            | `match().with().exhaustive()`                     |
| Single boolean check                                   | `asOption().filter()`                             |
| No `ts-pattern` / `prelude-ts` dependency              | early returns, a conditional, a lookup            |

`pnpm lint` enforces it with `BanSwitch` and `BanElseIf` in `eslint.config.mjs`
and the ESLint rule `standard/no-if-else` (`scripts/lint/no-if-else-rule.mjs`):
an `if`/`else` whose arms all return a value, or all assign the same variable,
is reported, and any other `else` needs `// else-branch: <reason>` directly
above the `if`.

---

## Functional Pipelines with `@3fv/prelude-ts`

In a package that depends on
[`@3fv/prelude-ts`](https://github.com/3fv/prelude-ts), use it for lightweight
functional wrappers — primarily `Option` via `asOption()`. This is not about
going full FP; it is about eliminating null-checks and making transformation
pipelines explicit. `@3fv/prelude-ts` itself and the packages below it write the
plain equivalent (an early return, a named helper).

### `asOption()` for wrapping and transforming nullable values

The core pattern: wrap a value in `Option`, chain operations with `.map()` and
`.tap()`, then unwrap with `.get()` or `.getOrElse()`.

**Promisifying callback APIs** (packages that depend on `@3fv/deferred`):

```ts
import { Deferred } from "@3fv/deferred"

function example(): Promise<void> {
  return Deferred.useCallback<void>(d =>
    randomNodeCallback(true, err => (err ? d.reject(err) : d.resolve()))
  ).promise
}
```

This wraps a `Deferred.useCallback<T>`, avoids a standalone `new Promise()`
constructor and keeps the pipeline linear.

**Construct-validate-unwrap:**

Build an object, run assertions as a side-effect, then unwrap — all without
intermediate variables:

```ts
const launchFiles: LaunchFiles = asOption({
  main: toBundleFile("main"),
  worker: toBundleFile("worker")
})
  .tap(files =>
    Object.entries(files).forEach(([name, file]) =>
      Assert.ok(file && Fs.existsSync(file), `${name} not found at ${file}`)
    )
  )
  .get()
```

---

## Options / Config / Defaults Pattern

A three-layer type system separates _what the caller can customize_, _what the
runtime needs_, and _how defaults are resolved_.

### The three types

```ts
/** What the caller provides. All fields optional. */
export interface FooOptions {
  /** The endpoint to connect to. */
  endpoint?: string
  /** The connect timeout in milliseconds. */
  timeoutMs?: number
}

/** What the implementation requires. All fields required. */
export interface FooConfig extends Required<FooOptions> {}

/** Factory function that resolves defaults (may be async). */
export async function createFooDefaultOptions(): Promise<Partial<FooOptions>> {
  return {
    endpoint: FooManager.DefaultEndpoint,
    timeoutMs: FooManager.DefaultTimeoutMs
  }
}
```

### Resolution via `lodash.defaults`

In a package that depends on lodash, merge caller options over defaults with
`defaults()`. The caller's explicit values win; anything they omitted gets the
default:

```ts
import { defaults } from "lodash"

async function create(options: FooOptions = {}) {
  const config = defaults(
    { ...options }, // spread to avoid mutating the input
    await createFooDefaultOptions()
  ) as FooConfig

  assert(isNotEmpty(config.endpoint), "foo endpoint is required")
  return new FooManager(config)
}
```

A package without lodash resolves the same layers with destructuring defaults
(`const { endpoint = FooManager.DefaultEndpoint } = options`) or an object
spread of the defaults under the caller's options; the three types stay.

### Conventions

| Concern            | Type                        | Notes                                                               |
| ------------------ | --------------------------- | ------------------------------------------------------------------- |
| Caller-facing API  | `FooOptions`                | All fields optional, documented with JSDoc                          |
| Internal runtime   | `FooConfig`                 | `Required<FooOptions>` — no optionality inside the class            |
| Default resolution | `createFooDefaultOptions()` | Returns `Partial<FooOptions>`, may be async                         |
| Merge strategy     | `defaults()` or destructure | Shallow merge, caller wins. Spread the input to avoid mutation      |
| Validation         | After merge                 | Assert required invariants (endpoint is valid, a file exists, etc.) |

### Required values are an `Input`, not `Options`

An `…Options` type holds only optional fields that have a default. What a caller
must supply (collaborators, request fields, a path with no sensible default) is
not an option:

- one required value is a plain parameter: `ConfigStore.create(path, options)`;
- several required values form an `…Input` interface with every field required,
  and no `Config` or defaults: `new Router(input, options)`;
- a type that mixes both is split into its `…Input` (or parameter) and its
  `…Options`.

`pnpm lint` enforces it with the ESLint rule `standard/options-config-defaults`
(`scripts/lint/options-config-defaults-rule.mjs`): an `…Options` type without
its `…Config` and `create…DefaultOptions`, or with a required member, is
reported unless it mirrors a shape defined elsewhere and says so with
`// options-shape: <reason>`.

**Why `Required<T>` instead of a separate interface?** It mechanically
guarantees the config shape mirrors the options shape. If you add a field to
`FooOptions`, the config type updates automatically. No drift.

**Async defaults are fine.** Binary lookups, filesystem checks, or environment
reads often need async. Making `createFooDefaultOptions()` async keeps the
factory honest about what it does.

### Namespace-scoped constants for defaults

Default values live as constants in a companion `namespace` declaration (see
"Factory Model" below), not as magic numbers in the defaults function:

```ts
export namespace FooManager {
  /** The endpoint used when the caller gives none. */
  export const DefaultEndpoint = "http://127.0.0.1:8765"
  /** The connect timeout used when the caller gives none. */
  export const DefaultTimeoutMs = 10_000
}
```

This makes defaults discoverable, overrideable by reference, and documents
intent.

---

## Factory Model

Use the **async static factory** (`create()`) with a **private constructor**
pattern only when one of the two criteria below is met. A class with a
synchronous, validation-free constructor stays a plain `new`-able class — adding
a factory just to follow a pattern is overhead.

**Use a factory when:**

1. Construction is **genuinely async** — filesystem checks, lookups, handshakes,
   anything that has to `await` before the instance is usable. Constructors
   can't be `async`.
2. The class is a **singleton** with a precondition that must be set before
   first use (see "Singleton variant" below).

**Don't use a factory when:**

- The constructor takes plain values and stores them — no I/O, no async, no
  validation that needs to fail loudly. A plain `new Foo(opts)` is clearer.
- The "factory" only forwards args to `new`. That is pattern-matching for its
  own sake.

`pnpm lint` enforces the two parts a tool can decide with the ESLint rule
`standard/factory-model` (`scripts/lint/factory-model-rule.mjs`): a class with a
static `create()` has a `private` constructor, and a `create()` that only
forwards its parameters to `new` is reported; a factory that must stay carries
`// factory: <reason>`.

### Structure

```ts
export class FooManager {
  /** Async factory — resolves defaults, validates, returns a ready instance. */
  static async create(options: FooOptions = {}): Promise<FooManager> {
    const config = defaults(
      { ...options },
      await createFooDefaultOptions()
    ) as FooConfig

    assert(isNotEmpty(config.endpoint), "endpoint is required")
    return new FooManager(config)
  }

  /** Private — force callers through create(). */
  private constructor(readonly config: FooConfig) {}

  /** The health-check URL of the configured endpoint. */
  get healthUrl(): string {
    return `${this.config.endpoint}/health`
  }
}

export namespace FooManager {
  /** The endpoint used when the caller gives none. */
  export const DefaultEndpoint = "http://127.0.0.1:8765"
  /** The connect timeout used when the caller gives none. */
  export const DefaultTimeoutMs = 10_000
}
```

### Why async factory + private constructor?

1. **Constructors can't be async.** Default resolution often involves filesystem
   or network checks. A static `create()` method can `await` these.
2. **Validation before instantiation.** The factory asserts invariants _before_
   handing back an instance. Callers never hold an invalid object.
3. **Single entry point.** The private constructor eliminates
   partially-configured instances. Every `FooManager` in existence was created
   through `create()` and passed validation.

### `start()` / `stop()` lifecycle

- `start()` acquires the resources of the instance and returns when it is ready;
  `stop()` releases them. Both are idempotent where feasible.
- Command-line arguments passed to a child process are always `string[]` arrays,
  never shell-interpolated strings. Conditional args use
  `if (x) args.push(...)`.

### Singleton variant

For process-global resources, use a static `get()` accessor with a precondition:

```ts
export class Registry {
  private static dataPath: string
  private static instance: Registry

  /** Sets the data path once, before the first `get()`. */
  static setDataPath(path: string): typeof Registry {
    assert(
      !this.dataPath || this.dataPath === path,
      "Data path can only be set once"
    )
    this.dataPath = path
    return this
  }

  /** The one registry of this process. */
  static get(): Registry {
    assert(!!this.dataPath, "Data path must be set first")
    if (!this.instance) {
      this.instance = new Registry()
    }
    return this.instance
  }

  private constructor() {}
}
```

**Key points:**

- `setDataPath()` is an explicit initialization step, not a constructor
  parameter. It can happen at startup before any consumer is instantiated.
- `get()` is idempotent after initialization. It asserts the precondition and
  lazily creates the singleton.
- Consumers never accept a `Registry` instance as a constructor parameter — they
  call `Registry.get()` directly.

### Namespace as companion object

Use TypeScript's declaration merging to attach constants, helper functions, and
sub-types to the class via a same-named `namespace`:

```ts
export class FooManager {
  /* ... */
}

export namespace FooManager {
  /** The endpoint used when the caller gives none. */
  export const DefaultEndpoint = "http://127.0.0.1:8765"
  /** The prefix of a recording name. */
  export const RecordingPrefix = "recording_"

  /** Pads an index to two digits. */
  export function padIndex(i: number): string {
    return String(i).padStart(2, "0")
  }

  /** The name of the recording with the given index. */
  export function toRecordingName(i: number): string {
    return `${RecordingPrefix}${padIndex(i)}`
  }
}
```

This keeps related constants and utilities co-located with their class without
polluting the instance API. Consumers access them as
`FooManager.DefaultEndpoint` — no separate constants file needed.

A frozen object is not a constant holder: `pnpm lint` reports every
`Object.freeze` call (`ExplainObjectFreeze` in `eslint.config.mjs`) unless it
freezes a run-time value and says so with `// runtime-freeze: <reason>`.

---

## Naming Conventions

### Path variables

- **Directory** references use the suffix `Path`: `buildPath`, `packagePath`,
  `dataPath`.
- **File** references use the suffix `File`: `manifestFile`, `configFile`,
  `entryFile`.
- **Subpath constants** (relative segments within a parent directory, not
  absolute) use `Subpath`: `ModelsSubpath`.

`pnpm lint` enforces it with `ExplainDirectoryName` and `ExplainFilePathName` in
`eslint.config.mjs`: a name ending in `Dir`, `Directory` or `Folder`, or in
`FilePath` or `FileName`, is reported unless it names a value another system
defines and says so with `// external-value: <reason>`.

### Acronyms

An acronym's letters share one case: all capitals in a PascalCase position
(`UITheme`, `IPCChannel`), all lower case as the first word of a lower-camel
name (`uiTheme`, `apiKey`), all capitals after it (`serverURL`, `dataURLs`). A
word is never written in capitals (`sessionId`, `TimeoutMs`). The acronyms and
the words that look like them are registered once, in
`scripts/lint/acronym-words.mjs`; `pnpm lint` enforces it with
`standard/acronym-case`. An UPPER_SNAKE_CASE enum member is not a word sequence
and is not checked.

### Enums

String enums map each member to a string equal to the member's name, character
for character (`Member = "Member"`). The value is serialization-friendly,
readable in logs, and works as a literal matcher without casting.

A member is written in **UPPER_SNAKE_CASE** (`NOT_RUNNING = "NOT_RUNNING"`) or
in **lower_snake_case** (`not_running = "not_running"`). A package picks one
style per enum and does not mix the two inside it. PascalCase members are not
allowed.

```ts
// ✓ RIGHT — UPPER_SNAKE_CASE, value equals the member name
enum ProcessState {
  STOPPED = "STOPPED",
  NOT_RUNNING = "NOT_RUNNING",
  RUNNING = "RUNNING"
}

// ✓ RIGHT — lower_snake_case, value equals the member name
enum TurnDetectionType {
  server_vad = "server_vad",
  semantic_vad = "semantic_vad"
}

// ✗ WRONG — PascalCase or camelCase members, or a value that is not the name
enum ProcessState {
  Stopped = "Stopped",
  notRunning = "not_running",
  RUNNING = "running"
}
```

**Numeric enums** whose numbers are a contract keep their numbers: a
comparator's `-1`, `0` and `1`, an exit code, a protocol constant. Their members
are still UPPER_SNAKE_CASE or lower_snake_case.

**A value fixed by an outside contract** (a protocol or API of another product,
a standard, a name another system owns) keeps its owner's spelling, and the enum
or member carries `// external-value: <reason>` directly above it; the reason is
mandatory and names who defines the value.

`pnpm lint` enforces it with `standard/no-quoted-internal-name`
(`scripts/lint/no-quoted-internal-name-rule.mjs`): a member that is neither
UPPER_SNAKE_CASE nor lower_snake_case and a string member whose value is not its
name are reported, except in an enum marked `// external-value: <reason>`.
`standard/no-enum-name-in-member`
(`scripts/lint/no-enum-name-in-member-rule.mjs`) reports a member that repeats a
word of its enum's name (`PlaybackStopReason.SLEEP`, not
`PlaybackStopReason.PLAYBACK_STOP_SLEEP`); a member that must keep the word is
marked `// enum-member-name: <reason>`.

**One concept has one enum, declared once.** An enum is never declared a second
time: not under the same name in another file or package, not under another name
with the same members, and not as a copy for a test or a fixture. Consumers
import the one declaration, which lives in the lowest package of the layering
that every consumer can depend on; code that needs some of the members derives a
type from the enum (next section) instead of re-declaring them.

`pnpm lint` enforces it with the ESLint rule `standard/no-duplicate-enum`
(`scripts/lint/no-duplicate-enum-rule.mjs`): two enums with the same name, or
with the same set of member values, are reported, and so is an enum whose
members are all members of another enum (a partial copy is still a copy). An
enum that must repeat another carries `// duplicate-enum:ignore: <reason>`
directly above it; the reason is mandatory.

**Never re-declare an existing shared symbol.** Before declaring a type, enum,
schema, constant or event name, look for the symbol that already carries it: a
dependency's own declarations, the `@3fv/*` libraries below this one in the
layering, then the package's own shared modules. One concept has one
declaration.

### Internal names need no quotes

A value a library defines is a valid identifier, so it is declared and read
without quotes. `-`, `/` and `.` never appear in it. An enum member follows the
Enums rule; a name that is not an enum member (a key of an object, class,
interface or type, a command id, an option key) is lower camel case
(`serverURL`, `stopSession`), and code refers to it through a constant of a
constants namespace (`Settings.ServerURL = "serverURL"`).

```ts
// Wrong: an internal value that needs quotes
enum FrameType {
  "task.state_changed" = "task.state_changed"
}
FrameType["task.state_changed"]

// Right
enum FrameType {
  TASK_STATE_CHANGED = "TASK_STATE_CHANGED"
}
FrameType.TASK_STATE_CHANGED
```

The only exception is a value defined outside the repository: a protocol or API
of another product, a standard (HTTP headers, media types, language tags, DOM
attributes, CSS selectors) or a name owned by another system (npm package
names). It keeps its owner's spelling, and its declaration carries
`// external-value: <reason>` directly above the enum, member, property or
statement; the reason is mandatory and names who defines the value.

```ts
// external-value: HTTP header names (RFC 9110)
enum HTTPHeader {
  "content-type" = "content-type"
}
```

A file name a library defines is never an enum member, because its value cannot
be its name: file names are constants of a constants namespace
(`export namespace ConfigConstants { export const ConfigFile = "config.yaml" }`).

`pnpm lint` enforces it with `standard/no-quoted-internal-name`: a quoted key
and a member read through a quoted key are reported unless the declaration is
marked external.

### Duplicated code

A block of 5 or more code lines that occurs 3 or more times, or of 8 or more
code lines that occurs 2 or more times, anywhere in the repository, is extracted
into one shared function that every occurrence calls. `pnpm lint` enforces it
with the ESLint rule `standard/no-duplicate-code`
(`scripts/lint/no-duplicate-code-rule.mjs`). Blocks that differ only in
identifier names are the same block, and so are blocks that differ only in
literal values of executable code (function bodies, module-level calls and
control flow), which the shared function takes as parameters; literal values in
data (object and array literals, module-level constants, schema definitions,
test titles) must be equal, so tables of one shape are not copies of each other.
An enum member in data, or naming a callback, is compared like the literal it
holds, so rows keyed by different members are different rows. A block that must
stay duplicated is wrapped in `// jscpd:ignore-start: <reason>` and
`// jscpd:ignore-end`; the reason is mandatory.

### String unions derive from enums — never hand-written

A hand-written union of string literals is a closed set without its enum.
**Declare the identity enum and use its members**; when a union TYPE is
genuinely needed, DERIVE it from an enum instead of re-spelling literals
(mechanically enforced by `BanStringLiteralUnion` in `eslint.config.mjs`):

```ts
// ✗ WRONG — closed sets with no enum
export type PresenceState = "active" | "sleeping"
private stateCache: Status | "unread" = "unread"

// ✓ RIGHT — the identity enum IS the set…
export enum PresenceState { ACTIVE = "ACTIVE", SLEEPING = "SLEEPING" }
enum StateCacheSentinel { UNREAD = "UNREAD" }   // even a 1-member sentinel

// …and any needed union DERIVES:
export type LevelName = `${Level}`                        // template over the enum
type PrimitiveType = keyof typeof LeafType                // member-name union
type SafeLevel = Level.debug | Level.info | Level.warn    // enum-MEMBER union (subset)
```

Single literal types stay fine (`type: "response.done"` event discriminators).
When one enum must alias another package's declaration, use
`export import Feed = Source.Feed` inside the namespace — ONE declaration, zero
call-site churn.

### Types build on types — never cut out of one

A type is built from smaller types; it is never defined by what it lacks. The
part two types share is declared once as a base, and the larger type extends it
(for zod: a base schema whose `.shape` the larger one spreads, or `.extend()`).
`Omit`, `Pick`, `Exclude` and `Extract` (and mapped or conditional types that do
the same, and a zod schema's `.pick()` and `.omit()`) never refine a type or
schema the repository declares and are never nested; a library type may be
refined once (`Omit<ServerOptions, "port">`).

```ts
// ✗ WRONG — nested, and the props are what is left of the root's
export interface FormProps extends Omit<
  Omit<BoxProps, "children">,
  "onChange"
> {
  onChange: FormChange
}

// ✓ RIGHT — the type's own members are the base
export interface FormProps extends FormOwnProps, RootProps {}
```

A rare case that cannot be built up says why: `// type-refinement: <reason>`.
`pnpm lint` enforces it with `standard/no-own-type-refinement`
(`scripts/lint/no-own-type-refinement-rule.mjs`).

### Numeric literals

Use numeric separators for timeouts and large values. `15_000` reads as "15
seconds" at a glance; `999_999` is obviously "a large number."

`pnpm lint` enforces it with `BanUnseparatedNumber` in `eslint.config.mjs`: a
number of five or more digits without a separator is reported.

---

## File & Directory Naming

### Directories — always `kebab-case`

Every directory in `src/` and `tests/` uses `kebab-case`. No camelCase, no
PascalCase, no underscores. Multi-word directory names are hyphen-separated.

- **Correct**: `src/process-monitor/`, `src/log-tailing/`,
  `tests/helpers/process-monitor/`.
- **Wrong**: `src/processMonitor/`, `src/ProcessMonitor/`,
  `src/process_monitor/`.

This applies even when the directory mirrors a class whose source file is
PascalCase — the file is `ProcessMonitor.ts`, the directory holding it is
`process-monitor/`. Runtime identifiers and other in-memory values are
independent of directory casing — those follow their own rules.

### File names — case follows primary export

- **PascalCase** for files whose primary export is a class, interface, type
  alias, or class + companion namespace: `Deferred.ts`, `Container.ts`,
  `Future.ts`.
- **camelCase** for files that export functions, constants, or utility
  collections with no primary class/type — and utilities are **topic files,
  never one-function files**: `asyncUtils.ts`
  (sleep/retry/debounce/withTimeout), `netUtils.ts`, `textUtils.ts`. A file
  named after its single function (`sleep.ts`, `atomicFileWrite.ts`) is wrong —
  fold it into its topic.
- **`index.ts`** is the barrel re-export file. Always lowercase. `Constants.ts`
  (cross-cutting package constants) is the sanctioned PascalCase exception at
  the package root.
- The filename matches the primary export name exactly: `Deferred.ts` exports
  `class Deferred`; `Translate.ts` exports `type Translate`.
- When a file has both a primary type AND helper functions, the type wins — the
  file is PascalCase, functions live alongside the type with no rename pressure.
- A file under a wildcard `exports` entry is public: renaming it is a breaking
  change (see "Public API").

`pnpm lint` enforces it with the ESLint rule `standard/file-naming`
(`scripts/lint/file-naming-rule.mjs`): a directory that is not kebab-case, a
PascalCase file without an export of its name, a camelCase file whose primary
export is a type, a file that holds only the function it is named after, and a
generic or numbered name are reported; a file whose name must stay carries
`// file-name: <reason>`.

---

## Barrel Exports (`index.ts`)

Every subdirectory with one or more publicly-consumed files gets an `index.ts`
barrel that re-exports those files. The barrel is the public face of the
subdirectory — consumers import from the directory path or the package root,
never from a specific `.ts` file inside it.

### Rules

- **One barrel per directory with public exports.** Empty / internal-only
  directories don't need one.
- **Barrel contents are `export * from "./<file>"` lines only.** No logic, no
  types, no constants.
- **A module with a clear primary export may export it as default, and its
  barrel re-exports it with `export { default } from "./<file>.js"`.** The
  primary export is the class or value the package or subpath is named after
  (`import Deferred from "@3fv/deferred"`). A barrel holds at most one such
  line, only the `default` specifier (never `export { default as X }`), with its
  extension; every other named re-export stays banned. Reason: a default import
  has no name to keep in step with the package, and the barrel stays a list of
  re-export lines with no logic.
- **Parent barrels re-export child subdirectories** via
  `export * from "./<subdir>/index.js"` — NOT `./<subdir>`. The ESM resolver
  needs the full specifier.
- **Barrel paths INCLUDE extensions and DO reference `.js`.**
  `export * from "./rpc/index.js"`, not `"./rpc"`.
- **No wildcard re-exports of third-party surface.** Never
  `export * from "some-dependency"` — consumers import a dependency's types from
  the dependency.

`pnpm lint` enforces it with the ESLint rule `standard/barrel-exports`
(`scripts/lint/barrel-exports-rule.mjs`): a directory under `src/` without an
`index.ts`, a barrel statement that is no `export * from` line (bar one
`export { default } from` line), a barrel specifier without its extension and a
wildcard re-export of another package are reported; an internal-only directory
says so in its first file with `// internal-directory: <reason>`.

### Example

```
src/
├── index.ts                 # export * from "./rpc/index.js"; export * from "./feature/index.js"
├── rpc/
│   ├── index.ts             # export * from "./Paths.js"
│   └── Paths.ts             # export namespace APIPaths { ... }; export type Handler<...>
└── feature/
    ├── index.ts             # export * from "./FeatureManifest.js"
    └── FeatureManifest.ts    # export interface FeatureManifest { ... }
```

Consumers write `import { APIPaths, type Handler } from "@scope/package"` — they
don't need to know whether `APIPaths` lives under `rpc/` or `feature/`.
Reorganizing the internal layout stays transparent to consumers as long as the
barrel keeps re-exporting the same names (and no wildcard-exported file is
renamed).

### Why

- **Refactor locality.** Moving `APIPaths` from `src/api/` to `src/rpc/` should
  not break a single downstream import.
- **Single source of truth for the surface area.** Reviewing the root `index.ts`
  answers "what does this package expose" in one read.
- **Prevents deep-path coupling.**
  `import { X } from "@scope/package/internal/deep/file"` is an anti-pattern —
  it defeats the barrel and locks the layout.

### No `src/` traversal in `import` / `export` — EVER

**No `import` or `export` statement anywhere in this repo may contain `src/` in
its specifier.** Applies to every file: production code, tests, tooling scripts,
barrels, examples. No exceptions.

- **Correct**: `import { X } from "@scope/package"` or `"@scope/package/sub"`
  for anything outside the importing root, `"./Foo.js"` / `"../bar/index.js"`
  inside one root.
- **Wrong**: any specifier containing `/src/` (e.g. `"../src/X.js"`,
  `"../../src/services/Y.js"`, `"@scope/package/src/Z.js"`), and any import out
  of `src/` into `tests/` or `scripts/`.

Tests, benchmarks, scripts and other packages consume a source root through its
package name (the `exports` map, resolved by `node16`/`bundler` module
resolution against the build output), exactly as an external consumer would.
Reaching into `src/` compiles the sources a second time under another
configuration, bypasses the `exports` map and the emitted declarations, and
breaks when folders are renamed. If an import path tempts you to include `src/`,
the entry point is missing — add an export.

`pnpm lint` enforces it with `no-restricted-imports` for `import` and `export`
statements and `BanSrcInDynamicSpecifier` in `eslint.config.mjs` for `import()`,
`require()` and jest module mocks.

---

## Variable Declarations

### Joined `const` declarations

Group related bindings into a single `const` statement with comma-separated
declarators when they form a logical unit — particularly for destructuring
alongside derived values:

```ts
const cfg = { ...this.config },
  { packagePath, buildPath, dataPath } = cfg,
  launchTime = new Date().toISOString().replace("Z", "").slice(0, 23)
```

Use joined declarations when:

- The bindings are derived from the same source (parsing argv, destructuring
  config).
- They share a lifecycle and will be used together.
- The group reads as "set up these related values."

`pnpm lint` enforces it with `ExplainSeparateConst` in `eslint.config.mjs`: a
`const` statement directly after another is reported unless it carries
`// separate-const: <reason>`.

### Destructuring over member-coalesce

When pulling members off one object into locals — with defaults, renames, or
both — **destructure**; never re-spell the member name in an accessor + `??`
chain (enforced by `BanMemberCoalesceDeclarator`):

```ts
// ✗ WRONG
const threshold = turnDetection.threshold ?? DefaultThreshold,
  paddingMs = turnDetection.prefixPaddingMs ?? DefaultPrefixPaddingMs

// ✓ RIGHT — defaults + renames live in the pattern
const {
  threshold = DefaultThreshold,
  prefixPaddingMs: paddingMs = DefaultPrefixPaddingMs
} = turnDetection
```

Notes: async defaults are fine
(`const { binary = await which("node") } = options`); a fallback to ANOTHER
member destructures both then coalesces the locals
(`const { primary, fallback } = options` → `primary ?? fallback`); optional
chains and computed members (`arr[0] ?? x`) stay accessor-form.

### Module-level joined declarations

Top-level setup uses the same pattern:

```ts
const scriptName = last(process.argv[1].split("/")),
  cleanArgs = process.argv.slice(2).filter(arg => !arg.startsWith("--inspect"))
```

---

## `asOption` for Constructor/Init Tweaks

In a package that depends on `@3fv/prelude-ts`, beyond nullable unwrapping, use
`asOption` to construct an object and apply initialization side-effects in a
single expression. The pattern is: build the value, `.tap()` to mutate or
validate, `.get()` to unwrap.

```ts
const launchFiles: LaunchFiles = asOption({
  main: toBundleFile("main"),
  worker: toBundleFile("worker")
})
  .tap(files =>
    Object.entries(files).forEach(([name, file]) =>
      Assert.ok(
        file && Fs.existsSync(file),
        `${name} file not found at ${file}`
      )
    )
  )
  .get()
```

This replaces the imperative equivalent:

```ts
// Avoid:
const launchFiles = { main: toBundleFile("main") /* ... */ }
for (const [name, file] of Object.entries(launchFiles)) {
  Assert.ok(file && Fs.existsSync(file), `${name} file not found at ${file}`)
}
```

The `asOption` form keeps construction and validation as a single expression
that can be assigned inline in a joined `const` declaration, a function return,
or a parameter position.

`pnpm lint` reports the imperative form, a loop over `Object.entries` that calls
`Assert.ok`, with `BanValidationLoop` in `eslint.config.mjs`. A package without
`@3fv/prelude-ts` validates in a named helper.

Use this pattern for:

- Constructing an object and immediately validating all its fields.
- Building a value and logging or registering it as a side-effect.
- Any case where you want "construct then tweak" without a mutable intermediate.

**NEVER `asOption(await …).tap(…).get()`** (enforced by `BanAsOptionAwait`).
Wrapping an ALREADY-AWAITED value just to tap a side effect and immediately
unwrap is ceremony — bind the value and use plain statements (or compose a
genuine `Future` pipeline when chaining async stages):

```ts
// ✗ WRONG
claimEndpoint = async (): Promise<string> =>
  asOption(await claim(options.endpoint ?? null, DefaultEndpoint))
    .tap(endpoint => claimed.add(endpoint))
    .get()

// ✓ RIGHT — the awaited value is already a plain binding
claimEndpoint = async (): Promise<string> => {
  const endpoint = await claim(options.endpoint ?? null, DefaultEndpoint)
  claimed.add(endpoint)
  return endpoint
}
```

---

## No Inline Literals

All meaningful string and number literals must be extracted into the companion
`namespace` of the relevant class. No magic numbers or strings in method bodies.

> **Note:** For global constants, a `namespace` declaration is not required.
> **Note:** For `const` arrays which contain only literal values, that will not
> mutate, use `as const`.

### Constants in namespaces

```ts
export class Connection {
  /* ... */
}

export namespace Connection {
  /** The endpoint used when the caller gives none. */
  export const DefaultEndpoint = "ws://127.0.0.1:8765/v1/realtime"
  /** The connect timeout used when the caller gives none. */
  export const DefaultConnectTimeoutMs = 25_000
}
```

The default factory references these, never raw values:

```ts
export async function createConnectionDefaultOptions(): Promise<
  Partial<ConnectionOptions>
> {
  return {
    url: Connection.DefaultEndpoint,
    connectTimeoutMs: Connection.DefaultConnectTimeoutMs
  }
}
```

### Namespace scope rules

Every class that has associated constants, sub-types, or utility functions gets
a companion namespace:

```ts
// Constants and defaults
export namespace Service {
  /** The restarts attempted before the service gives up. */
  export const MaxRestarts = 3
  /** The time a stop waits for the service to exit. */
  export const StopTimeoutMs = 5_000
}

// Sub-types (response shapes, typed-client generics, error fragments)
export namespace Protocol {
  export interface OutputItemDoneEvent {
    event_id: string
    output_index: number
  }
  export enum TurnDetectionType {
    server_vad = "server_vad",
    semantic_vad = "semantic_vad"
  }
}
```

The namespace serves three roles depending on context:

1. **Default values and timeouts.**
2. **Path constants and builders.**
3. **Sub-types and response interfaces.**

If a literal appears in a method body and is not a trivially obvious value (like
`0`, `""`, or `true`), extract it.

---

## Interface Design

| Interface            | Role                              | All fields optional?        | Example                                  |
| -------------------- | --------------------------------- | --------------------------- | ---------------------------------------- |
| `FooOptions`         | Caller input                      | Yes                         | `ConnectionOptions`, `ContainerOptions`  |
| `FooConfig`          | Runtime config                    | No (`Required<FooOptions>`) | `ConnectionConfig`, `ContainerConfig`    |
| `FooInput`           | Required values the caller gives  | No                          | `{ label, kind }` of a construction call |
| `Foo.Identity`       | Construction-safe ctor descriptor | No                          | read by the base ctor, never overridden  |
| Named interface/type | Every other object shape          | By its purpose              | no inline object type in a signature     |

Every object shape gets a **named** interface or type: an inline object type
(`{ a: string }` written in a signature) is reported by `BanInlineTypeLiteral`.
Inline function types in parameter position stay allowed.

---

## Module-Level Concerns

### Signal handlers at module scope

In an executable script or a bin entry, register `SIGINT`/`SIGTERM` handlers
once at the top level, not inside a command handler:

```ts
const shutdown = async () => {
  await session?.stop()
}
process.on("SIGINT", () => void shutdown())
process.on("SIGTERM", () => void shutdown())
```

The handler references a module-level `session` variable that gets assigned when
a command creates one. This avoids re-registering handlers per command and
ensures cleanup runs regardless of which command is active. A library never
registers a process signal handler on import: it exposes `stop()`/`dispose()`
and lets the application decide.

### Module state

Cross-cutting values (parsed arguments, derived paths) live in a module-level
state object populated once at startup; handlers destructure from it rather than
re-parsing or threading arguments through every parameter. A library keeps no
mutable module state that outlives a `stop()`/`dispose()` call.

---

## Extracted Helper Functions

Extract logically distinct operations into named module-level functions, even if
called only once. This makes intent clear, enables reuse, and keeps handlers
focused. An immediately-invoked inline function is reported by `BanInlineIIFE`:
give it a name.

```ts
function loadSessionConfig(): SessionConfig {
  const { configFile } = GlobalArgs
  Assert.ok(isNotEmpty(configFile), `Config file path is required`)
  Assert.ok(Fs.existsSync(configFile), `config file not found: ${configFile}`)
  return JSON.parse(Fs.readFileSync(configFile, "utf-8"))
}
```

These helpers assert preconditions and return typed values. Handlers become
one-liners:

```ts
await createSession(loadSessionConfig()).loadState().startAndWait()
```

---

## Fluent Method Chaining

Methods that configure or mutate an instance should return `this` to enable
chaining:

```ts
class Session {
  loadState(): this {
    // load state from disk...
    return this
  }
}

// Enables:
await createSession(config).loadState().startAndWait()
```

Prefer chains over intermediate variables when the sequence reads as a pipeline
of operations on the same object. Break the chain across lines for readability
when it exceeds ~80 characters.

---

## General Conventions

- **`Assert.ok()` liberally.** Validate preconditions at the top of public
  methods and factory functions. Fail fast with a clear message rather than
  propagating `undefined` through the call stack.
- **JSDoc on every symbol and member.** That covers every exported symbol
  (functions, classes, interfaces, type aliases, enums, constants), every class
  property and member — `private` and `protected` ones included — every
  interface property, and every enum member. **Skip:** local (function-scoped)
  variables only. The examples in this guide leave JSDoc out where it is not the
  point. **Object literals** are strongly typed, and the members of their type
  carry the JSDoc: the properties of a literal are not documented again. An
  exported object literal carries JSDoc itself, and a property whose value is
  unusual for that property (a timeout of 100,000 ms where 3,000 ms is the norm)
  gets a comment that says why. `pnpm lint` enforces it with the ESLint rule
  `standard/jsdoc-on-declarations`
  (`scripts/lint/jsdoc-on-declarations-rule.mjs`). The JSDoc of an exported
  symbol is what consumers read in their editor and in the generated API
  documentation: it states behavior and units, not the implementation.
- **Lodash for focused utilities.** In a package that depends on lodash, use
  `defaults`, `range`, `last` — the small, composable functions, imported by
  name from the package root: `import { defaults, last } from "lodash"`, never a
  per-function `lodash/<name>` path. Don't import lodash for things TypeScript
  or `Array` methods handle natively. `pnpm lint` enforces the import form with
  `ExplainLodashModule` in `eslint.config.mjs`; the one module that needs the
  whole lodash object says so with `// lodash-module: <reason>`.
- **No string literals for known values.** If a value is defined in an enum,
  constant, or namespace, reference the identifier — never the raw string or
  number.
- **`isNil` / `isDefined` from `@3fv/guard` are THE null guard.** Raw `== null`
  / `!= null` comparisons are not used: `isNil(value)` / `isDefined(value)` name
  the intent and narrow the type the same way. `@3fv/guard` itself defines them,
  and the few raw comparisons inside their implementation carry
  `// raw-null-guard: <reason>`. `pnpm lint` enforces it with
  `ExplainRawNullGuard`, `BanTypeofUndefined` and `BanLodashNullGuard` in
  `eslint.config.mjs`.
- **Injected classes are value imports; services have no import cycles.** In a
  package that uses `@3fv/ditsy`, a class injected through the container is
  imported as a value, never with `import type`, and no two services import each
  other: decorator metadata emits `Object` for a type-only import and
  `undefined` for a class caught in an import cycle, so the container cannot
  resolve the dependency.
- **Modern code.** Prefer `forEach`, spreads, `map`, `filter` and `reduce` over
  `for` loops and other legacy style code; a loop or a `try` is allowed where it
  reads more clearly.
- **OOP & FP (functional programming)** is preferred over old-school
  if/else/switch and generally branching code. Where the package depends on the
  library:
  - `Future` from `@3fv/prelude-ts` for async flows.
  - `Option`/`asOption` from `@3fv/prelude-ts` for optional values and chained
    flows.
  - `Either` from `@3fv/prelude-ts` for error handling.
  - `match` from `ts-pattern` for pattern matching.
  - Never `new Promise` or `.then` / `.catch` chains: use `Deferred.useCallback`
    from `@3fv/deferred`, a `Future` pipeline, or `await`. A primitive whose
    purpose is to construct or chain a promise says so with
    `// promise-primitive: <reason>` (see "Explained Bans"). `pnpm lint`
    enforces it with `ExplainNewPromise`, `ExplainPromiseChain` and, for code
    serialized into a string, `ExplainSerializedPromiseChain` in
    `eslint.config.mjs`.

---

## Explained Bans

Some constructs are banned by default and a site keeps one only with a reason: a
comment `// <marker>: <reason>` **directly above** the statement, member or
declaration that holds it. The reason is mandatory, states the technical cause,
and is not a name or a date. `standard/no-unexplained-syntax` reports the
construct when the marker is missing; the rule files report their own constructs
the same way. There is no allow-list file and no `eslint-disable`: inline
suppression comments have no effect.

| Marker                  | Construct it explains                                                                                             |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `external-value`        | a name, enum or key an outside system defines (protocol, standard, tool); also a `Dir`/`FilePath` name it defines |
| `lodash-module`         | a `lodash/<name>`, default or namespace import of lodash                                                          |
| `runtime-freeze`        | an `Object.freeze` of a run-time value                                                                            |
| `separate-const`        | a `const` statement directly after another `const`                                                                |
| `unknown-boundary`      | `unknown` where a value truly arrives untyped (parsed JSON, a caught error)                                       |
| `any-boundary`          | `any` at a real boundary the type system cannot describe                                                          |
| `serialized-code`       | promise syntax inside code serialized into a string (and a rule message that names the syntax)                    |
| `raw-null-guard`        | a raw `null` / `undefined` comparison (the guard's own definitions)                                               |
| `logger-form`           | a `getLogger` call that is not `const log = getLogger(import.meta.url)`                                           |
| `deferred-import`       | an `import()` inside a function                                                                                   |
| `promise-primitive`     | `new Promise` or a `.then` / `.catch` chain in a primitive that must construct or chain a promise                 |
| `console-primitive`     | a `console` write in a library below `@3fv/logger-proxy` that writes to the console by design                     |
| `else-branch`           | an `else` that is not an expression (`standard/no-if-else`)                                                       |
| `options-shape`         | an `…Options` type that mirrors a shape defined elsewhere (`standard/options-config-defaults`)                    |
| `factory`               | a `create()` that must stay a factory (`standard/factory-model`)                                                  |
| `file-name`             | a file whose name must differ from the file-naming rule (`standard/file-naming`)                                  |
| `internal-directory`    | a `src/` directory without a barrel because it is internal (`standard/barrel-exports`)                            |
| `duplicate-enum:ignore` | an enum that repeats another (`standard/no-duplicate-enum`)                                                       |
| `enum-member-name`      | an enum member that keeps a word of its enum's name (`standard/no-enum-name-in-member`)                           |
| `type-refinement`       | an `Omit`/`Pick`/`Exclude`/`Extract` of an own type (`standard/no-own-type-refinement`)                           |
| `jscpd:ignore-start`    | a block that must stay duplicated, closed by `// jscpd:ignore-end` (`standard/no-duplicate-code`)                 |

Two library markers deserve their reasons spelled out:

- **`promise-primitive`** marks a primitive whose job is to construct a promise
  or chain `.then`: `Deferred`, `Future`, and `@3fv/guard`'s helpers whose
  return is synchronous or asynchronous by design. Code that merely consumes
  promises uses `await`.
- **`console-primitive`** marks a library below `@3fv/logger-proxy` that writes
  to the console by design (it has no logger to use). Every other package logs
  through `@3fv/logger-proxy` (see "Logging — per-file `log`, clean std
  streams").

**Files whose purpose is console output are exempt as a category**, not per
site: build and standard-tooling scripts (`scripts/*.mjs`, `scripts/standard/`,
`.pnpmfile.cjs`) and logging appenders with their tests. The category globs live
in `eslint.config.mjs`; a file outside them takes the marker.

---

## Timer & Handle Hygiene

**Every `setTimeout` armed inside a `Promise.race` is cleared when the race
settles**, and long-lived module timers are `.unref()`d so a library never keeps
its consumer's process alive.

`pnpm lint` enforces the first part with the ESLint rule
`standard/raced-timer-cleared` (`scripts/lint/raced-timer-cleared-rule.mjs`): a
function that calls `Promise.race` and arms a `setTimeout` clears it in a
`finally`.

```ts
let escalation: ReturnType<typeof setTimeout> | null = null
const timer = Deferred.useCallback<"timeout">(deferred => {
  escalation = setTimeout(() => deferred.resolve("timeout"), StopTimeoutMs)
}).promise
try {
  return await Promise.race([exited, timer, aborted])
} finally {
  if (isDefined(escalation)) clearTimeout(escalation)
}
```

Same discipline for every resource: sockets closed on both paths, child stdio
consumed, spawned probe children awaited. In tests, a helper child's lifetime is
tied to the WORKER (block on stdin → pipe EOF ends it on any parent death),
reaped in `afterAll` with the exit AWAITED — and the handle deliberately NOT
`unref()`d, so a failed cleanup is loud instead of hidden.

---

## Logging — per-file `log`, clean std streams

- In a package that depends on `@3fv/logger-proxy`, every file that logs makes
  its OWN logger, named `log`, with `getLogger`:
  `const log = getLogger(import.meta.url)` in ESM modules,
  `const log = getLogger(__filename)` in CJS modules. NEVER `export const log` /
  import a shared one (it erases the per-module category). Never name a logger
  `out`.
- A package below `@3fv/logger-proxy` does not log. A library that must write to
  the console by design marks the write `// console-primitive: <reason>`.
- CLI DATA output (tables, JSON) is written to `process.stdout` by the tool's
  bin entry, raw bytes with no diagnostic prefix. Apart from a bin entry, the
  logging appenders and the exempt script category (see "Explained Bans"),
  nothing writes to `process.stdout` / `process.stderr`.
- `console.*` is banned (jest buffers it; the framework writes through).

`pnpm lint` enforces it with `BanExportedLogger`, `BanForeignGetLogger` and
`ExplainLoggerForm` in `eslint.config.mjs` (a `getLogger` call in another form
carries `// logger-form: <reason>`), `ExplainConsole` and
`no-restricted-properties` for the std streams, and `standard/file-naming` for a
module named `logger`, `log` or `logging` (the logging library's own `Logger.ts`
carries `// file-name: <reason>`).

---

## Error-Handling Primitives

Pick by what you do with the outcome — never by habit. In a package that depends
on `@3fv/prelude-ts` and `@3fv/guard`:

| You want to…                                               | Use                           |
| ---------------------------------------------------------- | ----------------------------- |
| branch on success/failure (`.match`, `.getOrElse`, `.map`) | `Either.try(fn)`              |
| run a side-effect best-effort, swallow, ignore result      | `guard(fn)` from `@3fv/guard` |
| run a fn, swallow, get value-or-default                    | `getValue(fn, fallback)`      |

A package below `@3fv/prelude-ts` uses `try`/`catch` and rethrows with the
cause: `throw new Error(message, { cause })`. A new error built inside an error
handler without the handled error as its `cause` is reported by
`BanBareErrorInHandler`, and an error message re-spelled from another error's
message by `BanErrorMessageRestring`.

**Never call `Either.try` and discard the `Either`** — on `void`-returning fns
it throws `liftEither got undefined!`, and semantically it is `guard`'s job
(enforced by `BanDiscardedEitherTry` in `eslint.config.mjs`).

**Never silently swallow an RPC/network error.** Every `catch` around a remote
request or network call reports the error's MESSAGE (the remote reason is the
whole point), level by intent when a logger is available: `debug` for expected
retry-loop control flow, `warn` for tolerated transients, `error` (+ rethrow)
for the unexpected. A library without a logger rethrows with the cause.

---

## One Generic Facade per Concept

A concept with several implementations keyed by a closed discriminator gets ONE
generic entry point; the per-variant backends are private and named
`<facadeName><Variant>`:

```ts
export namespace SettingsStore {
  export async function read<T extends SettingType>(
    type: T,
    context: Context
  ): Promise<SettingValue<T>> {
    const value = await match(type as SettingType)
      .with(SettingType.STRING, () => readString(context.config))
      .with(SettingType.NUMBER, () => readNumber(context.config))
      .with(SettingType.SECRET, async () => readSecret(context.secretsFile))
      .otherwise(() => {
        throw new Error(`SettingsStore: unsupported setting type ${type}`)
      })
    return value as SettingValue<T> // the ONE cast, at the dispatch point
  }
}
```

Never scattered per-variant public functions for one concept — and never merge
DIFFERENT concepts into one facade (reading ≠ validation: `SettingsStore` vs
`SettingEntrySchema`).

---

## Options Compose Domain Types

An `Options`/`Config`/`Input` interface COMPOSES the richest existing domain
types — never a flat bag of primitives re-spelling what those types carry:

```ts
// ✓ RIGHT — domain members; endpoints/paths/roles derive INSIDE the component
export interface WorkerProcessOptions {
  manifest: WorkerManifest // id/entries/settings of the worker
  config?: ResolvedConfig // the configuration the process acts on
  tuning?: WorkerTuningOptions // genuine per-instance leaves, typed, defaulted
  extraArgs?: string[]
}
```

Red flags: a field derivable from another member (`endpointHost` next to
`endpoint`), empty arrays as role markers, callers hand-assembling
`${host}:${port}` strings. If more than ~5 primitive fields survive, look again.

---

## ESM-only Dependencies from CJS

The libraries ship both `lib/cjs` and `lib/esm` builds. A dependency is a plain
static `import` at the top of the file. Never scatter `await import("dep")`
across functions. When the CJS build cannot load an ESM-only dependency, the
dependency is isolated in ONE module (and a test proves both builds load it),
and that module's `import()` carries `// deferred-import: <reason>`. Jest needs
`NODE_OPTIONS=--experimental-vm-modules` (already set in the test scripts).

`pnpm lint` enforces it with `ExplainFunctionScopedImport` in
`eslint.config.mjs`: an `import()` inside a function is reported unless it
carries `// deferred-import: <reason>`.

---

## Naming Standards (binding)

| Concept                | Standard                                            | Banned                                                                   |
| ---------------------- | --------------------------------------------------- | ------------------------------------------------------------------------ |
| get-or-throw helper    | `assert*` (`assertKnownFeature`, `assertExclusive`) | `require*` (Node global collision)                                       |
| factory                | `create*`                                           | `make*`, `build*` (as factory stems)                                     |
| newly created          | `new*`                                              | `fresh*`                                                                 |
| build composition      | `append`                                            | `apply` (collides with `Function.apply`)                                 |
| facade variant backend | `<facadeName><Variant>` (`readSecret`)              | any fresh stem                                                           |
| every word spelled out | `prefixPaddingMs`, `ProcessManager`                 | `pfxPadMs`, `ProcMgr` — only `id` and unit suffixes (`Ms`, `Sec`) exempt |

When a name is corrected, the correction IS the standard — sweep every
occurrence in the same change; no half-renames. A rename of an exported name is
a breaking change (see "Breaking changes").

`pnpm lint` enforces the first three rows with `id-match`, `BanRequireMember`,
`BanFactoryStem` (functions and methods named `make*` or `build*`) and
`BanFreshName` in `eslint.config.mjs`.

---

## Design Discipline

- **Never decide by file count or "simpler".** "Fewer files", "less surface",
  "less ceremony" are not inputs to a design decision. When the choice is
  between more semantic/typed/explicit structure and fewer files, take the
  structure.
- **No ceremony ≠ less structure.** Ceremony is EMPTY wrapping (a lambda around
  one call, dead indirection, two styles for one goal). A typed per-slot
  `register*` method is not ceremony — it is semantic structure the API
  requires.
- **Execute the entire plan.** A plan is a single deliverable; every enumerated
  item lands or its deferral is explicitly agreed. A passing test is sampled
  coverage, not the acceptance criterion.
- **The public API is not an experiment.** Anything exported is supported until
  a major release removes it; export what the design needs and nothing else.
