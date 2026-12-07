# `@3fv/electron-utility-process-manager` examples

Two Electron applications that use the library from the `main`, `renderer` and
utility (`node`) processes. This package is private: it is a member of the
repository's pnpm workspace and is never published.

- [`simple`](simple): the bare-bones approach, with as little typing as possible
- [`complex`](complex): the same flow, fully typed through a request map and the
  typed service client
- [`common`](common): what both share. `exampleMain.ts` starts the service and
  talks to it from the main process, `exampleRenderer.ts` creates the renderer's
  client, and `exampleNode.ts` is the utility process both services run (it
  answers `ping` and pushes an event for every request)

Each example has a `<name>Main.ts` (main process) and a `<name>Renderer.ts` +
`<name>Renderer.html` (renderer).

## Commands

Run these from the repository root, after `pnpm install`:

| Command                                    | What it does                                                                                                   |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `pnpm build`                               | Builds the library, which the examples compile against                                                         |
| `pnpm build:examples`                      | Compiles this package (`tsc -b`) to `lib-examples/`                                                            |
| `pnpm example --example=<simple\|complex>` | Runs the built example in Electron under electronmon (`--break` pauses the main process)                       |
| `pnpm example:smoke`                       | Builds, then runs both examples headless: each exits 0 once its renderer got the answer, or 1 after 30 seconds |

The library is a `workspace:*` dependency, so at run time the examples load it
by its package name from `node_modules`. `tsconfig.json` maps the same names to
the library's `lib/cjs` build for type checking. Compiled output goes to
`lib-examples/`, which is not tracked.

See the [repository README](../README.md) for the library itself.
