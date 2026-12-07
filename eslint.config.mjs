// =============================================================================
// The library standard's eslint: mechanical enforcement of the recurring
// violation classes of STYLE.md. This file is identical in every library
// that follows the standard.
//
// Scope discipline:
//  - Every source file of the repository is linted, TypeScript and JavaScript
//    alike (`SourceFiles`), declaration files included; only dependencies,
//    build and generated output and agent tool state are ignored. The rules
//    that read the tree themselves list the same files
//    (scripts/lint/lint-source-files.mjs).
//  - Formatting belongs to prettier (prettier.config.mjs): eslint-config-prettier
//    is applied LAST so no rule here can fight it.
//  - The tsconfig compiles with `strictNullChecks: false` (tsconfig.base.json):
//    no rule below assumes strict-null semantics.
//  - Syntactic rules only (no type-checked linting).
//  - `error` means the class is BANNED and the tree is clean of it, for EVERY
//    file, with no debt list, no ratchet and no per-file exemption; banning a
//    class means fixing every occurrence in the same change.
//
// Where the rules live:
//  - a class of syntax with no exception is a `no-restricted-syntax` entry
//    (`AllBans`);
//  - a class a site may keep with a stated reason is an entry of
//    `standard/no-unexplained-syntax` (`AllExplainedBans`): the site carries
//    `// <marker>: <reason>` directly above it. There is no allow-list file;
//  - a rule that needs more than a selector (the file's name, the repository's
//    other files, a comparison across arms) is a rule of scripts/lint.
//
// Deliberately NOT enforced here (and why): the design rules that need a
// reader (one facade per concept, options that compose domain types, which
// constants belong to a class's companion namespace, whether a precondition
// is asserted, whether a literal is operational); STYLE.md governs.
// =============================================================================
import eslint from "@eslint/js"
import tseslint from "typescript-eslint"
import prettier from "eslint-config-prettier"

import { acronymCaseRule } from "./scripts/lint/acronym-case-rule.mjs"
import { barrelExportsRule } from "./scripts/lint/barrel-exports-rule.mjs"
import { factoryModelRule } from "./scripts/lint/factory-model-rule.mjs"
import { fileNamingRule } from "./scripts/lint/file-naming-rule.mjs"
import { jsdocOnDeclarationsRule } from "./scripts/lint/jsdoc-on-declarations-rule.mjs"
import { noDuplicateCodeRule } from "./scripts/lint/no-duplicate-code-rule.mjs"
import { noDuplicateEnumRule } from "./scripts/lint/no-duplicate-enum-rule.mjs"
import { noEnumNameInMemberRule } from "./scripts/lint/no-enum-name-in-member-rule.mjs"
import { noIfElseRule } from "./scripts/lint/no-if-else-rule.mjs"
import { noOwnTypeRefinementRule } from "./scripts/lint/no-own-type-refinement-rule.mjs"
import { noQuotedInternalNameRule } from "./scripts/lint/no-quoted-internal-name-rule.mjs"
import { noUnexplainedSyntaxRule } from "./scripts/lint/no-unexplained-syntax-rule.mjs"
import { optionsConfigDefaultsRule } from "./scripts/lint/options-config-defaults-rule.mjs"
import { racedTimerClearedRule } from "./scripts/lint/raced-timer-cleared-rule.mjs"

/**
 * The `standard` plugin: the standard's own rules, one module each in
 * scripts/lint. `no-identity-arrow` is written here: an identity arrow `x => x`
 * is an identity function, and `no-restricted-syntax` (esquery) cannot assert
 * that the body names the parameter.
 */
const standardPlugin = {
    meta: { name: "standard" },
    // external-value: ESLint rule ids and plugin names, which ESLint and its plugins define
    rules: {
      // Repository-wide rules: duplicated code is extracted, and an enum is
      // declared once (STYLE.md 'Duplicated code', 'Enums').
      "no-duplicate-code": noDuplicateCodeRule,
      "no-duplicate-enum": noDuplicateEnumRule,
      "no-quoted-internal-name": noQuotedInternalNameRule,
      // An acronym's letters share one case in every name the repository
      // declares (STYLE.md 'Acronyms').
      "acronym-case": acronymCaseRule,
      // An enum member never repeats a word of its enum's name
      // (STYLE.md 'Enums').
      "no-enum-name-in-member": noEnumNameInMemberRule,
      // A type builds on other types, never refines a type the repository
      // declares (STYLE.md 'Types build on types').
      "no-own-type-refinement": noOwnTypeRefinementRule,
      // The STYLE.md rules a selector cannot decide; each rule file names its
      // section.
      "barrel-exports": barrelExportsRule,
      "factory-model": factoryModelRule,
      "file-naming": fileNamingRule,
      "jsdoc-on-declarations": jsdocOnDeclarationsRule,
      "no-if-else": noIfElseRule,
      "no-unexplained-syntax": noUnexplainedSyntaxRule,
      "options-config-defaults": optionsConfigDefaultsRule,
      "raced-timer-cleared": racedTimerClearedRule,
      "no-identity-arrow": {
        meta: {
          type: "problem",
          docs: {
            description:
              "Use a named identity function instead of an `x => x` arrow."
          },
          messages: {
            useNamedIdentity:
              "Use a named identity function (lodash `identity` where the package depends on lodash) instead of an `x => x` arrow."
          },
          schema: []
        },
        create(context) {
          return {
            ArrowFunctionExpression(node) {
              const [param] = node.params
              if (
                node.params.length === 1 &&
                param.type === "Identifier" &&
                node.body.type === "Identifier" &&
                node.body.name === param.name
              ) {
                context.report({ node, messageId: "useNamedIdentity" })
              }
            }
          }
        }
      }
    }
  },
  /**
   * STYLE.md "match() over switch always".
   */
  BanSwitch = {
    selector: "SwitchStatement",
    message:
      "No `switch`: use early returns, a lookup, or match() where the package depends on ts-pattern (STYLE.md 'match() over switch always')."
  },
  /**
   * STYLE.md "Extracted Helper Functions": an immediately-invoked function
   * expression hides a nameable operation inside an expression slot — extract a
   * named local helper (the claim/pair/pairs pattern) or use
   * asOption().tap().get().
   */
  BanInlineIIFE = {
    selector:
      "CallExpression[callee.type='ArrowFunctionExpression'], CallExpression[callee.type='FunctionExpression']",
    message:
      "No inline IIFEs — extract a named local helper (STYLE.md 'Extracted Helper Functions')."
  },
  /**
   * strictNullChecks is off: NEVER add a `| null` union to a return type. The
   * compiler doesn't enforce it, so it is dead ceremony; write the plain type,
   * callers guard with `isNil` / `isDefined`.
   */
  BanNullUnionReturn = {
    selector:
      ":function > TSTypeAnnotation.returnType TSUnionType > TSNullKeyword",
    message:
      "No `| null` return-type ceremony — strictNullChecks is OFF, the union is unenforced clutter; write the plain type."
  },
  /**
   * No inline (anonymous) object types: every object shape gets a NAMED
   * interface/type. Inline function types in parameter
   * position stay allowed (STYLE.md's own signatures use them).
   */
  BanInlineTypeLiteral = {
    selector: "TSTypeLiteral",
    message:
      "No inline object types — declare a named interface/type (STYLE.md 'Interface Design')."
  },
  /**
   * A parameter demands
   * the minimum REAL data — one field → the indexed-access type
   * (`alive: ProcessLivenessSnapshot["alive"]`), several optional fields →
   * Partial<T>, the real object → T. A Pick<T,K> parameter forces callers to
   * assemble a synthetic one-off object that is neither the domain object nor a
   * plain value. Return types and genuine data-model projections are out of
   * scope (the selector matches parameter positions only).
   */
  BanPickParameter = {
    selector:
      ":matches(FunctionDeclaration, FunctionExpression, ArrowFunctionExpression, TSDeclareFunction, TSEmptyBodyFunctionExpression, TSMethodSignature, TSFunctionType) > :matches(Identifier, ObjectPattern, ArrayPattern, RestElement, AssignmentPattern, TSParameterProperty) TSTypeReference[typeName.name='Pick']",
    message:
      'No Pick<T,K> parameter contracts — one field → indexed access (T["field"]), several optional fields → Partial<T>, otherwise T.'
  },
  /**
   * A hand-written
   * union of string literals is a closed set without its enum. Declare the
   * identity enum and use its members — or, when a union TYPE is genuinely
   * needed, derive it from an existing enum (`${Enum}` template /
   * keyof typeof Enum / a union of Enum.member types) or reuse the generated
   * type that already carries the spellings.
   */
  BanStringLiteralUnion = {
    selector: "TSUnionType > TSLiteralType > Literal[raw=/^[\"']/]",
    message:
      "No hand-written string-literal unions — declare the identity enum, or derive the union from one (`${Enum}` / keyof typeof Enum) (STYLE.md 'String unions derive from enums')."
  },
  /**
   * STYLE.md "asOption" carve-out: wrapping an
   * ALREADY-AWAITED value in asOption just to tap a side effect and get() it
   * back is ceremony — bind the value and use plain statements (or a genuine
   * Future pipeline when composing async stages).
   */
  BanAsOptionAwait = {
    selector: "CallExpression[callee.name='asOption'] > AwaitExpression",
    message:
      "Never asOption(await …) — bind the awaited value and use plain statements (or a genuine Future pipeline) (STYLE.md 'asOption')."
  },
  /**
   * STYLE.md "Destructuring over member-coalesce":
   * `const local = obj.member ?? Default` re-spells the member name at every
   * pull — destructure with defaults/renames instead:
   * `const { member: local = Default } = obj`. Computed members (`arr[0]`) and
   * optional chains stay accessor-form.
   */
  BanMemberCoalesceDeclarator = {
    selector:
      "VariableDeclarator > LogicalExpression.init[operator='??'] > MemberExpression.left[computed=false]",
    message:
      "Destructure with a default — `const { member: local = Default } = obj` — not `const local = obj.member ?? Default` (STYLE.md 'Destructuring over member-coalesce')."
  },
  /**
   * NEVER rewrite a caught
   * error into a bare Error that restrings it — the root cause + its stack + message
   * are SWALLOWED. Wrap it: new Error(message, { cause }). (a) the restring
   * tell — a caught error's `.message`/`.stack` (or `toMessage(err)`) interpolated
   * into a new Error.
   */
  BanErrorMessageRestring = {
    selector:
      "NewExpression[callee.name=/^(Error|TypeError|RangeError|EvalError|SyntaxError|URIError)$/] :matches(CallExpression[callee.name='toMessage'], MemberExpression[property.name=/^(message|stack)$/][object.name=/^(err|error|e|ex|cause|reason)$/])",
    message:
      "Don't restring a caught error into a bare Error — use `new Error(message, { cause })` so the root cause + its stack survive."
  },
  /**
   * (b) a bare (no-cause) native Error constructed inside an error handler that
   * RECEIVES the error (Either.mapLeft/ifLeft/recoverWith, Promise.catch,
   * Future.onFailure) — it discards the very error being handled. Throw
   * `new Error(message, { cause })`. NOT Option's orElse/ifNone — those handle ABSENCE
   * (a None is not an error), so a new Error there has no cause to preserve.
   */
  BanBareErrorInHandler = {
    selector:
      "CallExpression[callee.property.name=/^(mapLeft|ifLeft|catch|recoverWith|onFailure)$/] NewExpression[callee.name=/^(Error|TypeError|RangeError|EvalError|SyntaxError|URIError)$/][arguments.length<2]",
    message:
      "A bare Error in an error handler (mapLeft/ifLeft/catch/recoverWith/onFailure) SWALLOWS the handled error — throw `new Error(message, { cause })`."
  },
  /**
   * STYLE.md "Type-pattern matching with `P`": an `if … else if …` chain is a
   * `match()` or early returns. (A plain `else` is `standard/no-if-else`.)
   */
  BanElseIf = {
    selector: "IfStatement > IfStatement.alternate",
    message:
      "No `else if` chains: use early returns, or match() where the package depends on ts-pattern (STYLE.md 'Type-pattern matching with P')."
  },
  /**
   * STYLE.md "Path variables": a directory reference ends in `Path`, a file
   * reference in `File`, a relative segment in `Subpath`. A few names other
   * packages define are excluded by name; any other name a tool dictates (jest's
   * `rootDir`, a webpack or esbuild option) keeps its spelling under
   * `// external-value: <reason>` directly above it, or above the object,
   * statement or declaration that holds it, the marker
   * `standard/no-quoted-internal-name` and `standard/acronym-case` read for
   * names another system defines.
   */
  ExplainDirectoryName = {
    selector:
      ":matches(Identifier, PrivateIdentifier)[name=/^(?!(isDirectory|absWorkingDir|rootDir)$)\\w+(Dir|Dirs|Directory|Directories|Folder|Folders)$/]",
    message:
      "No `…Dir` / `…Directory` / `…Folder` names: a directory reference ends in `Path` (`buildPath`), a relative segment in `Subpath` (STYLE.md 'Path variables'). A name a tool dictates keeps its spelling.",
    marker: "external-value"
  },
  /**
   * A file reference ends in `File`, never `FilePath` or `FileName`.
   */
  ExplainFilePathName = {
    selector:
      ":matches(Identifier, PrivateIdentifier)[name=/(FilePath|FileName|Filename)s?$|^(filePath|fileName)s?$/]",
    message:
      "No `…FilePath` / `…FileName` names: a file reference ends in `File` (`configFile`), a relative segment in `Subpath` (STYLE.md 'Path variables'). A name a tool dictates keeps its spelling.",
    marker: "external-value"
  },
  /**
   * STYLE.md "Numeric literals": five or more digits take separators.
   */
  BanUnseparatedNumber = {
    selector: "Literal[raw=/^[0-9]{5,}/]",
    message:
      "Numbers of five or more digits use numeric separators: `15_000`, not `15000` (STYLE.md 'Numeric literals')."
  },
  /**
   * STYLE.md "No `src/` traversal in `import` / `export` — EVER": the dynamic
   * `import()`, `require()` and jest module-mock specifiers that
   * `no-restricted-imports` does not see.
   */
  BanSrcInDynamicSpecifier = {
    selector:
      "ImportExpression:matches([source.value=/\\bsrc\\//], [source.quasis.0.value.raw=/\\bsrc\\//]), CallExpression:matches([callee.name='require'], [callee.property.name=/^(mock|unstable_mockModule)$/]):matches([arguments.0.value=/\\bsrc\\//], [arguments.0.quasis.0.value.raw=/\\bsrc\\//])",
    message:
      "No src/ in import(), require() or jest module-mock specifiers — use the package name (STYLE.md 'No src/ traversal')."
  },
  /**
   * STYLE.md "General Conventions": `isNil` / `isDefined` from @3fv/guard are
   * THE null guard — not `typeof x === "undefined"`, not lodash's `isNil`.
   */
  BanTypeofUndefined = {
    selector:
      "BinaryExpression[left.type='UnaryExpression'][left.operator='typeof'][right.type='Literal'][right.value='undefined']",
    message:
      "No `typeof x === \"undefined\"`: use `isNil(x)` / `isDefined(x)` from @3fv/guard (STYLE.md 'General Conventions')."
  },
  /**
   * The null guards come from @3fv/guard, not from lodash.
   */
  BanLodashNullGuard = {
    selector:
      "ImportDeclaration[source.value='lodash'] > ImportSpecifier[imported.name=/^(isNil|isNull|isUndefined)$/]",
    message:
      "Null guards come from @3fv/guard (`isNil`, `isDefined`), not from lodash (STYLE.md 'General Conventions')."
  },
  /**
   * STYLE.md "Logging — per-file `log`": every file makes its OWN logger with
   * `getLogger` from @3fv/logger-proxy; none is exported or shared.
   */
  BanExportedLogger = {
    selector:
      "ExportNamedDeclaration > VariableDeclaration > VariableDeclarator[id.name='log'], :matches(ExportNamedDeclaration, ExportDefaultDeclaration) CallExpression[callee.name='getLogger']",
    message:
      "Never export a logger: each file declares its own `const log = getLogger(import.meta.url)` (STYLE.md 'Logging')."
  },
  /**
   * `getLogger` is imported from @3fv/logger-proxy only.
   */
  BanForeignGetLogger = {
    selector:
      "ImportDeclaration[source.value!='@3fv/logger-proxy'] > ImportSpecifier[imported.name='getLogger']",
    message: "`getLogger` comes from @3fv/logger-proxy (STYLE.md 'Logging')."
  },
  /**
   * STYLE.md "Error-Handling Primitives": never call `Either.try` and discard
   * the `Either` — that is `guard`'s job.
   */
  BanDiscardedEitherTry = {
    selector:
      "ExpressionStatement > CallExpression[callee.object.name='Either'][callee.property.name='try']",
    message:
      "Never call `Either.try` and discard the `Either`: use `guard(fn)` from @3fv/guard for a best-effort side effect (STYLE.md 'Error-Handling Primitives')."
  },
  /**
   * STYLE.md "Naming Standards (binding)": a factory is `create*`, never
   * `make*` / `build*` (callables only: `buildPath` is a path, not a factory);
   * newly created is `new*`, never `fresh*`; a get-or-throw member is
   * `assert*`, never `require*` (`id-match` covers variables and functions).
   */
  BanFactoryStem = {
    selector:
      "Identifier[name=/^(make|build)[A-Z]/]:matches(:matches(FunctionDeclaration, TSDeclareFunction) > .id, :matches(MethodDefinition, TSAbstractMethodDefinition, TSMethodSignature) > .key, VariableDeclarator[init.type=/^(ArrowFunctionExpression|FunctionExpression)$/] > .id, :matches(PropertyDefinition, Property)[value.type=/^(ArrowFunctionExpression|FunctionExpression)$/] > .key, TSPropertySignature[typeAnnotation.typeAnnotation.type='TSFunctionType'] > .key)",
    message:
      "A factory is `create*`, never `make*` / `build*` (STYLE.md 'Naming Standards')."
  },
  /**
   * Something newly created is `new*`, never `fresh*`.
   */
  BanFreshName = {
    selector:
      "Identifier[name=/^fresh[A-Z]/]:matches(:matches(VariableDeclarator, FunctionDeclaration) > .id, ObjectPattern > Property[shorthand=true] > .value, :matches(MethodDefinition, PropertyDefinition, TSMethodSignature, TSPropertySignature) > .key)",
    message:
      "Something newly created is `new*`, never `fresh*` (STYLE.md 'Naming Standards')."
  },
  /**
   * A get-or-throw member is `assert*`, never `require*`.
   */
  BanRequireMember = {
    selector:
      "Identifier[name=/^require[A-Z]/]:matches(ObjectPattern > Property[shorthand=true] > .value, :matches(MethodDefinition, PropertyDefinition, TSMethodSignature, TSPropertySignature) > .key)",
    message:
      "A get-or-throw helper is `assert*`, never `require*` (STYLE.md 'Naming Standards')."
  },
  /**
   * STYLE.md "`asOption` for Constructor/Init Tweaks": construct-then-validate
   * is one `asOption({…}).tap(validate).get()` expression, not an object
   * followed by a validation loop.
   */
  BanValidationLoop = {
    selector:
      ":matches(ForOfStatement, ForInStatement)[right.callee.object.name='Object'][right.callee.property.name='entries']:has(CallExpression[callee.object.name='Assert'][callee.property.name='ok'])",
    message:
      "Validate a constructed object in place: `asOption({…}).tap(validate).get()`, not a loop over `Object.entries` (STYLE.md 'asOption for Constructor/Init Tweaks')."
  },
  /**
   * Every ban applies to EVERY file — there is no exemption list, no ratchet and
   * no per-file downgrade. A class is banned only
   * once the tree is clean of it.
   */
  AllBans = [
    BanSwitch,
    BanInlineIIFE,
    BanNullUnionReturn,
    BanInlineTypeLiteral,
    BanPickParameter,
    BanStringLiteralUnion,
    BanAsOptionAwait,
    BanMemberCoalesceDeclarator,
    BanErrorMessageRestring,
    BanBareErrorInHandler,
    BanElseIf,
    BanUnseparatedNumber,
    BanSrcInDynamicSpecifier,
    BanTypeofUndefined,
    BanLodashNullGuard,
    BanExportedLogger,
    BanForeignGetLogger,
    BanDiscardedEitherTry,
    BanFactoryStem,
    BanFreshName,
    BanRequireMember,
    BanValidationLoop
  ],
  // ---------------------------------------------------------------------------
  // Bans a site may keep with a stated reason (`standard/no-unexplained-syntax`):
  // `// <marker>: <reason>` directly above the statement, member or declaration.
  // ---------------------------------------------------------------------------

  /**
   * STYLE.md "General Conventions" (Lodash): named imports from the package
   * root, never a `lodash/<name>` path, a default or a namespace import.
   */
  ExplainLodashModule = {
    selector:
      "ImportDeclaration[source.value=/^lodash\\//], CallExpression[callee.name='require'][arguments.0.value=/^lodash\\//], ImportDeclaration[source.value='lodash'] > :matches(ImportDefaultSpecifier, ImportNamespaceSpecifier)",
    message:
      "Import lodash functions by name from the package root: `import { defaults, identity } from \"lodash\"` (STYLE.md 'General Conventions').",
    marker: "lodash-module"
  },
  /**
   * STYLE.md "Namespace as companion object": constants live in a companion
   * namespace; a frozen object is not a constant holder.
   */
  ExplainObjectFreeze = {
    selector:
      "CallExpression[callee.object.name='Object'][callee.property.name='freeze']",
    message:
      "No `Object.freeze` constant holders: constants are `export const` members of the class's companion namespace, closed sets are enums (STYLE.md 'Namespace as companion object').",
    marker: "runtime-freeze"
  },
  /**
   * STYLE.md "Joined `const` declarations": consecutive `const` statements are
   * one statement with comma-separated declarators. (An ambient `declare const`
   * declares nothing to join.)
   */
  ExplainSeparateConst = {
    selector:
      "VariableDeclaration[kind='const'][declare!=true] + VariableDeclaration[kind='const'][declare!=true]",
    message:
      "Join this `const` into the previous one: related bindings are one statement with comma-separated declarators (STYLE.md 'Joined const declarations').",
    marker: "separate-const"
  },
  /**
   * `unknown` and `any` appear only where a value genuinely arrives untyped
   * (parsed JSON, IPC payloads, caught errors); everywhere else the real type is
   * written. The marker names the boundary.
   */
  ExplainUnknown = {
    selector: "TSUnknownKeyword",
    message:
      "`unknown` belongs only where a value genuinely arrives untyped (parsed JSON, an IPC payload, a caught error): write the real type.",
    marker: "unknown-boundary"
  },
  /**
   * No `any`: the real type, or `unknown` at a real boundary.
   */
  ExplainAny = {
    selector: "TSAnyKeyword",
    message: "No `any`: write the real type, or `unknown` at a real boundary.",
    marker: "any-boundary"
  },
  /**
   * STYLE.md "General Conventions" (OOP & FP): the promise-chain ban also holds
   * for code serialized into a string for a page or a child process.
   */
  ExplainSerializedPromiseChain = {
    // serialized-code: the selector or message names the syntax it bans; it is no code
    selector:
      "Literal[value=/new Promise\\b|\\.then\\(|\\.catch\\(/], TemplateElement[value.raw=/new Promise\\b|\\.then\\(|\\.catch\\(/]",
    // serialized-code: the selector or message names the syntax it bans; it is no code
    message:
      "No `new Promise`, `.then(` or `.catch(` in serialized code either: use `await` (STYLE.md 'General Conventions').",
    marker: "serialized-code"
  },
  /**
   * STYLE.md "General Conventions": `isNil` / `isDefined` from @3fv/guard are
   * THE null guard; no raw comparison with `null` or `undefined`.
   */
  ExplainRawNullGuard = {
    selector:
      "BinaryExpression[operator=/^[!=]==?$/]:matches([left.type='Literal'][left.raw='null'], [right.type='Literal'][right.raw='null'], [left.type='Identifier'][left.name='undefined'], [right.type='Identifier'][right.name='undefined'])",
    message:
      "No raw `null` / `undefined` comparison: use `isNil(value)` / `isDefined(value)` from @3fv/guard (STYLE.md 'General Conventions').",
    marker: "raw-null-guard"
  },
  /**
   * STYLE.md "Logging — per-file `log`": the one form is
   * `const log = getLogger(import.meta.url)` (`getLogger(__filename)` in CJS).
   */
  ExplainLoggerForm = {
    selector:
      "CallExpression[callee.name='getLogger']:not(VariableDeclarator[id.name='log'] > [arguments.length=1]:matches([arguments.0.name='__filename'], [arguments.0.object.type='MetaProperty'][arguments.0.property.name='url']))",
    message:
      "A file's logger is `const log = getLogger(import.meta.url)` (`getLogger(__filename)` in CJS): named `log`, created from the module's own URL (STYLE.md 'Logging').",
    marker: "logger-form"
  },
  /**
   * STYLE.md "ESM-only Dependencies from CJS": never scatter `await import()`
   * across functions; a dependency is a static import.
   */
  ExplainFunctionScopedImport = {
    selector: ":function ImportExpression",
    message:
      "No `import()` inside a function: import the module statically at the top of the file (STYLE.md 'ESM-only Dependencies from CJS').",
    marker: "deferred-import"
  },
  /**
   * STYLE.md "General Conventions" (OOP & FP): never `new Promise`. A
   * primitive that wraps a callback API itself (`Deferred`, `Future`) says so:
   * `// promise-primitive: <reason>`.
   */
  ExplainNewPromise = {
    selector: "NewExpression[callee.name='Promise']",
    // serialized-code: the selector or message names the syntax it bans; it is no code
    message:
      "No `new Promise`: promisify a callback API with `Deferred.useCallback` from @3fv/deferred, or use a `Future` pipeline (STYLE.md 'General Conventions').",
    marker: "promise-primitive"
  },
  /**
   * No `.then` / `.catch` chains: `await`, or a `Future` pipeline. A primitive
   * whose return is sync or async by design says so with the same marker.
   */
  ExplainPromiseChain = {
    selector: "CallExpression[callee.property.name=/^(then|catch)$/]",
    message:
      "No `.then` / `.catch` chains: `await` the promise, or compose a `Future` pipeline from @3fv/prelude-ts (STYLE.md 'General Conventions').",
    marker: "promise-primitive"
  },
  /**
   * STYLE.md "Logging — per-file `log`": no `console`; a package that depends
   * on @3fv/logger-proxy logs through it. A library below logger-proxy that
   * writes to the console by design says why: `// console-primitive: <reason>`.
   * Files whose purpose is console output are a category below.
   */
  ExplainConsole = {
    selector: "MemberExpression[object.name='console']",
    message:
      "No `console`: log through @3fv/logger-proxy's per-file `log` (STYLE.md 'Logging').",
    marker: "console-primitive"
  },
  /**
   * Every ban a site may keep with a reason, in the order of the sections above.
   */
  AllExplainedBans = [
    ExplainDirectoryName,
    ExplainFilePathName,
    ExplainLodashModule,
    ExplainObjectFreeze,
    ExplainSeparateConst,
    ExplainUnknown,
    ExplainAny,
    ExplainSerializedPromiseChain,
    ExplainRawNullGuard,
    ExplainLoggerForm,
    ExplainFunctionScopedImport,
    ExplainNewPromise,
    ExplainPromiseChain,
    ExplainConsole
  ],
  /** The explained bans of files whose purpose is console output. */
  ConsoleFileExplainedBans = AllExplainedBans.filter(
    ban => ban !== ExplainConsole
  ),
  /** The JavaScript files: configurations, scripts and the lint rules. */
  JavaScriptFiles = ["**/*.js", "**/*.jsx", "**/*.mjs", "**/*.cjs"],
  /** The files every rule block applies to: TypeScript and JavaScript. */
  SourceFiles = [
    "**/*.ts",
    "**/*.tsx",
    "**/*.mts",
    "**/*.cts",
    ...JavaScriptFiles
  ],
  /**
   * The globals of Node.js that a JavaScript file of the repository runs with;
   * the CommonJS names (`require`, `module`) come with a `.cjs` file's source
   * type, not from here.
   */
  // external-value: the global names Node.js defines
  NodeGlobals = {
    AbortController: "readonly",
    Buffer: "readonly",
    URL: "readonly",
    URLSearchParams: "readonly",
    TextDecoder: "readonly",
    TextEncoder: "readonly",
    clearImmediate: "readonly",
    clearInterval: "readonly",
    clearTimeout: "readonly",
    console: "readonly",
    fetch: "readonly",
    process: "readonly",
    queueMicrotask: "readonly",
    setImmediate: "readonly",
    setInterval: "readonly",
    setTimeout: "readonly",
    structuredClone: "readonly"
  }
export default tseslint.config(
  {
    // Every source file of the repository is linted: TypeScript, JavaScript
    // (configurations, scripts, the lint rules themselves) and declaration
    // files. Ignored is only what is not repository source: dependencies,
    // build and generated output, and agent tool state.
    ignores: [
      "**/node_modules/**",
      "**/lib/**",
      "**/dist/**",
      "**/build/**",
      "**/generated/**",
      "**/coverage/**",
      "examples/lib-examples/**",
      "apidoc/**",
      // Agent tool state and scratch copies, not repository source.
      ".omc/**",
      ".omx/**",
      ".remember/**"
    ]
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // A JavaScript file runs in Node.js and sees its globals; a `.cjs` file is
    // a CommonJS module. A TypeScript file needs neither: typescript-eslint
    // turns `no-undef` off for it, since the compiler checks every name.
    files: JavaScriptFiles,
    languageOptions: { globals: NodeGlobals }
  },
  {
    files: ["**/*.cjs"],
    languageOptions: { sourceType: "commonjs" }
  },
  {
    files: SourceFiles,
    // external-value: ESLint rule ids and plugin names, which ESLint and its plugins define
    plugins: { standard: standardPlugin },
    // No suppressions: an ESLint directive comment has no effect, and
    // `no-warning-comments` below reports it.
    linterOptions: { noInlineConfig: true },
    // external-value: ESLint rule ids and plugin names, which ESLint and its plugins define
    rules: {
      // console is an explained ban (`ExplainConsole`), so a library below
      // logger-proxy can state why it writes to the console.
      "no-console": "off",

      // An `x => x` arrow IS lodash `identity`.
      "standard/no-duplicate-code": "error",
      "standard/no-duplicate-enum": "error",
      "standard/no-identity-arrow": "error",
      "standard/no-quoted-internal-name": "error",
      "standard/no-enum-name-in-member": "error",
      "standard/no-own-type-refinement": "error",
      "standard/acronym-case": "error",

      "standard/barrel-exports": "error",
      "standard/factory-model": "error",
      "standard/file-naming": "error",
      "standard/jsdoc-on-declarations": "error",
      "standard/no-if-else": "error",
      "standard/options-config-defaults": "error",
      "standard/raced-timer-cleared": "error",

      "no-restricted-syntax": ["error", ...AllBans],
      "standard/no-unexplained-syntax": ["error", ...AllExplainedBans],

      // No suppressions: every rule is an error for every file, so nothing is
      // switched off in a comment (`noInlineConfig` above makes an ESLint
      // directive inert as well), and no TypeScript error is silenced.
      // `no-warning-comments` reports all four with one message;
      // `ban-ts-comment` would report the `@ts-` ones a second time.
      "no-warning-comments": [
        "error",
        {
          terms: [
            "eslint-disable",
            "@ts-ignore",
            "@ts-expect-error",
            "@ts-nocheck"
          ],
          location: "anywhere"
        }
      ],
      "@typescript-eslint/ban-ts-comment": "off",

      // Get-or-throw helpers are assert*, NEVER require* (collides with the
      // Node global).
      "id-match": [
        "error",
        "^(?!require[A-Z]).*$",
        { properties: false, classFields: false, onlyDeclarations: true }
      ],

      // STYLE.md "No src/ traversal in import/export — EVER".
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/src/*", "**/src"],
              message:
                "No src/ in import specifiers — use the package name or the barrel (STYLE.md 'No src/ traversal')."
            }
          ]
        }
      ],

      // Raw stream writes live ONLY in the logging appenders (override
      // below).
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "stdout",
          message:
            "process.stdout belongs to the logging appenders only — use the logger (STYLE.md 'Logging')."
        },
        {
          object: "process",
          property: "stderr",
          message:
            "process.stderr belongs to the logging appenders only — use the logger (STYLE.md 'Logging')."
        }
      ],

      // `== null` matches both null and undefined; eqeqeq leaves it alone
      // (STYLE.md prescribes isNil / isDefined for the guard itself).
      eqeqeq: ["error", "always", { null: "ignore" }],

      // Off: `standard/no-unexplained-syntax` (`ExplainAny`) reports every
      // `any` and takes the `// any-boundary: <reason>` exception comment this
      // rule has no equivalent of.
      "@typescript-eslint/no-explicit-any": "off",

      // Defaults that fight house idioms or the loose tsconfig.
      "@typescript-eslint/no-namespace": "off", // companion namespaces ARE the style
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }
      ],
      "@typescript-eslint/no-require-imports": "off", // CJS package family
      // Off deliberately: the house style USES empty object shapes as
      // semantic structure — `interface FooConfig extends Required<FooOptions>
      // {}` (STYLE.md three-layer options), empty NAMED marker interfaces for
      // request shapes, and `{}` generic defaults. The rule
      // fights the named-types-everywhere philosophy.
      "@typescript-eslint/no-empty-object-type": "off",
      // A catch clause that rethrows a bare Error SWALLOWS the original (its message + stack).
      // Preserve it as `new Error(message, { cause })`.
      "preserve-caught-error": "error",
      "prefer-const": "error",
      "no-var": "error"
    }
  },
  {
    // Files whose purpose is console output: the scripts run directly, the
    // standard's own command-line tools, generators and `.pnpmfile.cjs`, which
    // pnpm runs and which reports the links it makes. The lint rules they share
    // (`scripts/lint/**`) stay under the ban.
    files: [
      "scripts/*.mjs",
      "scripts/standard/**",
      "scripts/common/**",
      "scripts/generators/**",
      ".pnpmfile.cjs"
    ],
    // external-value: ESLint rule ids and plugin names, which ESLint and its plugins define
    rules: {
      "no-restricted-properties": "off",
      "standard/no-unexplained-syntax": ["error", ...ConsoleFileExplainedBans]
    }
  },
  {
    // The logging appenders write to the console and the std streams by
    // design, and so do the tests that assert on them.
    files: ["**/appenders/*Appender.ts", "tests/**/*Appender.test.ts"],
    // external-value: ESLint rule ids and plugin names, which ESLint and its plugins define
    rules: {
      "no-restricted-properties": "off",
      "standard/no-unexplained-syntax": ["error", ...ConsoleFileExplainedBans]
    }
  },
  prettier
)
