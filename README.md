# Electron UPM (Utility Process Manager)

## Overview

`@3fv/electron-utility-process-manager` manages `1..n` `Electron.utilityProcess`
instances/services/processes via a single library & provides fully typed client
facades automatically

> **Protocol break in the next major version.** The names of `MessageKind` and
> `IPCChannel` are written on the wire between the main, renderer and utility
> processes, and they changed (`MessageKind.Request` is now
> `MessageKind.REQUEST`, and its value `"Request"` is now `"REQUEST"`). Every
> process of an application must run the same major version of this package: an
> old main process cannot talk to a new utility process. The `CHANGELOG.md`
> lists every change and how to migrate.

## Install

```shell
pnpm add @3fv/electron-utility-process-manager
```

In Node and Electron the CommonJS build always loads, so each process holds one
`upmNodeProcess` singleton. Native ESM consumers use the named exports (for
example `upmNodeProcess`) or `.default`.

## Usage

This library integrates into the `node`, `main` and `renderer` processes to
provide transparent access from any process to a `node`
(`Electron.utilityProcess`).

### Possible Use-cases

- main -> node
- renderer -> node
- node -> node

### Debugging Config (Applies to all examples)

In order to debug a service/utility process, simply add the following to the
`options` argument passed to `createService`

```typescript
// ENABLE DEBUGGING (standard node.js inspect config)
const options = {
  inspect: {
    break: true,
    port: 9449
  }
}
upmMainServiceManager.createService(
  "example-service",
  "/path/to/entry.js",
  options
)
```

> NOTE: If `break` is `true` the utility/service process will not be paused
> until a debugger is attached. the process will print a chrome debugging url
> (i.e. `ws://`)

### Pushing events from the utility process

`sendEvent` on the `node` side pushes any structured-cloneable value from the
utility process to its clients, as fire-and-forget. With no `clientId` it goes
to every client: the main process (`"main"`, exported as `MainClientId`) and
each client holding a port.

```typescript
import {
  MainClientId,
  upmNodeProcess
} from "@3fv/electron-utility-process-manager/node"

// EVERY CLIENT
upmNodeProcess.sendEvent({ progress: 0.5 })

// ONLY THE NAMED CLIENTS, RETURNS THE IDS IT WAS POSTED TO
upmNodeProcess.sendEvent({ progress: 0.5 }, MainClientId, "renderer-01")

// THE IDS WHICH CAN CURRENTLY BE PUSHED TO
upmNodeProcess.clientIds
```

Every client (`UPMMainService` in the main process and the `MessagePortClient`
returned by `createMainClient` or `UPMRendererClientFactory.createClient`)
receives pushed events through `addEventHandler`, which returns a function that
removes the handler (`removeEventHandler(handler)` does the same):

```typescript
const removeHandler = client.addEventHandler(data => {
  console.info(`Event pushed by the service`, data)
})
```

### Request errors

When a request handler in the utility process throws, the client's
`executeRequest(...)` rejects with a `UPMRequestError` that carries the original
error's `message`, `name`, `code` and `details`, plus its stack as
`remoteStack`:

```typescript
import { UPMRequestError } from "@3fv/electron-utility-process-manager"

try {
  await service.executeRequest("load", "missing.json")
} catch (err) {
  if (err instanceof UPMRequestError && err.code === "ENOENT") {
    console.warn(`Not found`, err.details)
  }
}
```

`details` must be structured-cloneable, since it crosses the process boundary.

A request that can no longer be answered rejects with a `UPMRequestError` whose
`code` is `RequestCancelledCode`: the utility process exited, the client's port
closed, the client was closed with `close()`, or the request timed out. This
holds for `UPMMainService.executeRequest(...)` and for every port client,
including those made with `createMainClient(...)`:

```typescript
import { RequestCancelledCode } from "@3fv/electron-utility-process-manager"

try {
  await client.executeRequest("load", "data.json")
} catch (err) {
  if (err.code === RequestCancelledCode) {
    console.warn(`The service went away before answering`)
  }
}
```

### Service exit

`UPMMainService.addExitHandler` reports the exit of the utility process. It
returns a function that removes the handler (`removeExitHandler(handler)` does
the same). `expected` is `true` when the exit follows a `stop()` and `false`
when the process exited on its own:

```typescript
const removeHandler = service.addExitHandler(({ code, expected }) => {
  if (!expected) {
    console.error(`Service exited unexpectedly (code=${code})`)
  }
})
```

### Logging

The library logs through `tracer`. Lifecycle messages (a service or a client
port being created, handlers being registered), warnings and errors are written;
the per-message lines (each message received, handled or sent) are logged at
`debug` and are not written.

### Examples

[`examples/`](examples) holds two Electron applications: `simple`, which avoids
typing wherever possible, and `complex`, which is fully typed through a request
map (`PingPongExampleService`) and the typed service client. Each runs a utility
process (`examples/common/exampleNode.ts`), talks to it from the main process
and from a renderer, and prints what it sees. See
[`examples/README.md`](examples/README.md) for how to build and run them.

The three sides of an application look like this:

```typescript
// UTILITY PROCESS
import { upmNodeProcess } from "@3fv/electron-utility-process-manager/node"

upmNodeProcess.addRequestHandler(
  "ping",
  async (_type, _messageId, what: string) => `pong: ${what}`
)
```

```typescript
// MAIN PROCESS
import { upmMainServiceManager } from "@3fv/electron-utility-process-manager/main"

const service = await upmMainServiceManager.createService("simple", entryFile),
  pong = await service.executeRequest("ping", "main")
```

```typescript
// RENDERER PROCESS
import { UPMRendererClientFactory } from "@3fv/electron-utility-process-manager/renderer"

const client = await UPMRendererClientFactory.createClient(
    "simple",
    "renderer-01"
  ),
  pong = await client.executeRequest("ping", "renderer")
```

## API

| Import                                           | Provides                                                                                                                                                                                                    |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@3fv/electron-utility-process-manager`          | The shared types and clients: `MessagePortClient`, `UPMRequestError`, `RequestCancelledCode`, `MessageKind`, `IPCChannel`, `PendingRequests`, the envelope helpers and `UPM` (the namespace of all of them) |
| `@3fv/electron-utility-process-manager/main`     | `upmMainServiceManager` (`UPMMainServiceManager`), `UPMMainService`                                                                                                                                         |
| `@3fv/electron-utility-process-manager/node`     | `upmNodeProcess` (`UPMNodeProcess`), `MainClientId`                                                                                                                                                         |
| `@3fv/electron-utility-process-manager/renderer` | `UPMRendererClientFactory`                                                                                                                                                                                  |

Each entry point runs in one kind of process: `main` and `renderer` need
`electron`, `node` needs `process.parentPort` (a `utilityProcess`).

## Layout

| Path                 | Contents                                                                  |
| -------------------- | ------------------------------------------------------------------------- |
| `src/`               | The sources: `common/`, `main/`, `node/` and `renderer/` entry points     |
| `tests/`             | Jest tests, which import the package by name                              |
| `tests/cjs/`         | Tests that mock `electron` or reload modules                              |
| `tests/integration/` | Real Electron main, utility and renderer processes (`.cjs` fixtures)      |
| `examples/`          | The sample applications (a private workspace package)                     |
| `lib/cjs`, `lib/esm` | The build: CommonJS and ES modules with declarations (ignored)            |
| `scripts/`           | Build, clean, the lockfile check, the example runner and the ESLint rules |

`STYLE.md` is the code style, and `AGENTS.md` describes the repository for
contributors and coding agents, including every command.

## Commands

[pnpm](https://pnpm.io) is the package manager, at the version pinned by the
`packageManager` field of `package.json`.

| Command                                    | What it does                                                                                   |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `pnpm build`                               | Compiles `src/` to `lib/cjs` and `lib/esm`                                                     |
| `pnpm build:examples`                      | Compiles the examples against the build                                                        |
| `pnpm example --example=<simple\|complex>` | Runs a built example in Electron (`--break` pauses the main process)                           |
| `pnpm example:smoke`                       | Runs both examples once without a visible window; each exits 0 when its renderer got an answer |
| `pnpm test`                                | Cleans, builds and runs the unit tests                                                         |
| `pnpm test:coverage`                       | The same, with the 100% coverage threshold on the unit tests                                   |
| `pnpm test:integration`                    | Runs real Electron processes (needs a display, `xvfb-run` on Linux), without coverage          |
| `pnpm lint`                                | ESLint, including this repository's own rules                                                  |
| `pnpm check`                               | Everything CI runs: format, lint, build, typecheck, coverage and integration                   |
| `pnpm dev`                                 | Rebuilds and reruns the tests on change                                                        |

`pnpm install` installs a [husky](https://typicode.github.io/husky/) pre-commit
hook (`.husky/pre-commit`) that runs `lockfile:verify`, `lint` and `test`, and
ends the commit at the first failure. `lockfile:verify` is the gate `pnpm check`
does not run: it reads the **staged** lockfile, so a `link:` or `file:`
reference to a local checkout cannot reach a commit. Pass `--no-verify` to skip
the hook once.

## Releasing

Releases run in GitHub Actions (`.github/workflows/release.yml`). `pnpm release`
starts a patch release; `pnpm release:minor` and `pnpm release:major` start the
others. The same is available as
`gh workflow run release.yml --ref master -f bump=<patch|minor|major>`, adding
`-f dist-tag=<tag>` to publish under a tag other than `latest`.

1. The version job installs from the lockfile, checks that the lockfile holds no
   link outside the repository, runs `pnpm check`, then bumps the version,
   commits, tags `vX.Y.Z` and pushes to `master`.
2. The publish job checks out that tag, builds it and runs `npm publish` through
   npm trusted publishing, so no npm token or two-factor prompt is involved. If
   it fails, re-run that job alone: it publishes the same tag.

Trusted publishing needs a one-time registration of the workflow on npm:

    npm trust github @3fv/electron-utility-process-manager --repo 3fv/electron-utility-process-manager --file release.yml --allow-publish
