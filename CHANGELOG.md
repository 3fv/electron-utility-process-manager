# Changelog

## Unreleased

### Changed (breaking)

- Requires `@3fv/guard` 2, `@3fv/deferred` 2 and `@3fv/prelude-ts` 1.1.
- **Wire protocol.** The members and the values of `MessageKind` and
  `IPCChannel` are written in UPPER_SNAKE_CASE. They travel between the main,
  renderer and utility processes, so **the main process, every renderer and
  every utility process of an application must run the same major version of
  this package**: a process of the old protocol is not understood by one of the
  new, and the mismatch shows as requests that never get an answer. Migration:
  update the package in the whole application at once, and rename the members
  you use:
  - `MessageKind.Event` is `MessageKind.EVENT` (`"Event"` is `"EVENT"`)
  - `MessageKind.Request` is `MessageKind.REQUEST` (`"Request"` is `"REQUEST"`)
  - `MessageKind.Response` is `MessageKind.RESPONSE` (`"Response"` is
    `"RESPONSE"`)
  - `IPCChannel.UPMServiceMessage` is `IPCChannel.UPM_SERVICE_MESSAGE`
    (`"UPMServiceMessage"` is `"UPM_SERVICE_MESSAGE"`)
  - `IPCChannel.UPMServiceNewClient` is `IPCChannel.UPM_SERVICE_NEW_CLIENT`
    (`"UPMServiceNewClient"` is `"UPM_SERVICE_NEW_CLIENT"`)
- **`NodeMessageType`** is removed; nothing used it.
- **`toRequestError(errorDetail)`** takes the structured error of the response
  only. It used to take the error message first and fall back to it when the
  response had no structured error, which only a utility process of an older
  version sends. Migration: pass `response.errorDetail`.
- **`Message.errorDetail`** is present whenever `error` is.
- **Options.** `CreateServiceOptions` is an interface of optional fields and
  `CreateServiceConfig` is `Required<CreateServiceOptions>`; the defaults come
  from `createCreateServiceDefaultOptions(serviceName)`. The set of fields is
  the same. The inline object type of `ServiceInspectConfig` is the named
  interface `ServiceInspectPort`.
- **Build.** The package is compiled to ES2022 (it was ES2017) with
  `useDefineForClassFields`, so class fields use define semantics, and the
  published files are `lib/cjs`, `lib/esm`, `src`, the README and this
  changelog. The ES module build is `lib/esm` (it was `lib/mjs`).
- **Dependencies.** `chalk` and `debug` are no longer dependencies; nothing
  imported them.

- **Declaration changes.** These types changed in a way that can matter to a
  type check, never at run time:
  - `MessageRequestMap` is an empty interface instead of the alias `{}`, and
    `NodeEnvelope` constrains its payload to `object` instead of `{}`.
  - `MessageRequestFnBase`, `MessageRequestFn`, `RequestHandler`,
    `PendingRequestMessage`, `IMessageClient`, `MessageError` and
    `UPMRequestError` write `any` as the new aliases `AnyData` and
    `AnyRequestMap`, which are `any`; `MessageRequestFn` reads the function with
    `infer`. Nothing a caller can pass or read changed.
  - `toMessageError` takes `unknown` (it took `any`): every thrown value is
    still accepted. It reads a thrown function as text, as before.
  - `MessageRequestFn`, `MessageRequestFnBase` and `RequestHandler` accept the
    same requests as before.

### Changed

- The declarations of `UPMNodeProcess` and `UPMRendererClientFactory` are
  documented and name `UPM.AnyRequestMap` where they wrote `any` (the same
  type), and the `default` export of `.` is declared in its own module; the
  `default` exports of `.`, `./node` and `./renderer` are the same values as
  before.
- The request bookkeeping of `MessagePortClient` and `UPMMainService` is one
  class, `PendingRequests`; the envelope construction is the `create…Envelope`
  helpers and `toPayload`; `ClientEventHandlers` and `ServiceExitHandlers`
  extend `HandlerSet`; the proxy of `getServiceClient()` is
  `createServiceClient(client)`. They are exported, and nothing else changed for
  callers.
- Types that used `any` are written with the exported aliases `AnyData` and
  `AnyRequestMap`.
- The examples are `examples/simple` and `examples/complex` on a shared
  `examples/common`; both accept `--smoke` (`pnpm example:smoke`), which runs
  the example once without a visible window and exits 0 when its renderer got an
  answer.

### Fixed

- `UPMMainServiceManager[Symbol.asyncDispose]()` destroyed no service: it looked
  the services up by the first character of their names.
- `createService(...)` never settled when the utility process exited while
  starting, and `stop()` of such a service waited for an exit that had happened
  already.
- A request whose `postMessage` throws is forgotten: its timer used to stay
  armed and reject a promise nobody awaited when it fired.
- The never-used private `UPMMainService.onPortClose` is removed.
