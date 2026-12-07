/**
 * ESLint rule `standard/file-naming` (STYLE.md "File & Directory Naming"
 * and "Logging"; `STYLE.md 'Naming Standards'`). Reported on the first
 * line of a file:
 *
 * - a directory on its path that is not kebab-case (the children of a
 *   `locales` directory carry the i18next language tag and are exempt, and a
 *   tool's dot-directory such as `.storybook` is kebab-case after its dot). A
 *   directory that holds no source file is reported in the first source file
 *   of the nearest directory that has some;
 * - a generic (`helpers`, `misc`, `stuff`) or numbered/temporary base name;
 * - a base name that is neither PascalCase nor camelCase, except the names of
 *   the app layout (`entry-*.ts`, `NN-<stage>-<name>.ts` init scripts, files
 *   under a `bin` directory). A JavaScript file (`.mjs`, `.cjs`, `.js`, `.jsx`)
 *   may also be named in kebab-case, in dot-separated parts and with a leading
 *   dot (`package-electron-app.mjs`, `webpack.config.electron-main.mjs`,
 *   `file-naming-rule.test.mjs`, `.pnpmfile.cjs`), as the names its tools fix
 *   are (`STYLE.md 'Naming Standards'`); such a name says what the file
 *   is, not what it exports, so the export checks below skip it. A
 *   declaration file is named by its part before `.d.ts`;
 * - a PascalCase or camelCase base name (the part before its first `.`, so
 *   tests and stories too) whose acronyms do not share one case, that writes a
 *   word in capitals, or that holds a run of capitals that is no registered
 *   acronym (`STYLE.md 'Acronyms'`): `ipcUtils.ts` and
 *   `UIState.ts` are right, `IpcRoute.ts` is `IPCRoute.ts`. Its words are
 *   those of `acronym-words.mjs`, the one word splitter; the `file-name`
 *   exception does not cover it, since the case is not about the exports;
 * - a PascalCase file without an export of its name (`<Subject>Constants.ts`
 *   is exempt);
 * - a camelCase file whose export of the PascalCase name (`ipcChannel` names
 *   `IPCChannel`) is a class, interface, type or enum: the type wins and the
 *   file is PascalCase;
 * - a camelCase file whose only export is one function of the file's name: a
 *   utility belongs in its topic file. A React hook under a `hooks` directory
 *   is exempt: each hook (`useRouter`) has a file of its own there;
 * - a `.tsx` file that exports a React component but is not named after it in
 *   PascalCase, and one that exports more than one component: each exported
 *   component has a file of its own, named after it (React's convention). A
 *   component is an exported PascalCase function whose body renders JSX, a
 *   class that extends React's `Component` or `PureComponent`, or a const made
 *   by a function that renders JSX, by `styled`, `memo`, `forwardRef` or
 *   `lazy`, or by a component factory: a function of the file, or of a module
 *   it imports by a relative path, whose body renders JSX (`createStyledBox`);
 * - a module named `logger`, `log` or `logging`: every file makes its own
 *   `log`, so no module holds a shared one.
 *
 * The files are those `lint-source-files.mjs` lists: TypeScript and
 * JavaScript of the whole workspace.
 *
 * `index.ts` and test files are checked for their base name only. A file whose
 * name must stay although its exports say otherwise carries
 * `// file-name: <reason>` in a comment, as does the logging library's own
 * `Logger.ts` (a shared-logger module name); generic names, directories and a
 * file of several components have no exception.
 */

import Fs from "node:fs"
import Path from "node:path"
import ts from "typescript"
import { isDefined, isNil } from "./predicates.mjs"

import { acronymCasedName, NameWordKind, nameWords } from "./acronym-words.mjs"
import {
  createExceptionReader,
  ExceptionMessages
} from "./lint-exception-comments.mjs"
import {
  listSourceDirectoryPaths,
  listSourceFiles,
  pathSegments,
  RootPath,
  ScanSubpaths
} from "./lint-source-files.mjs"

/** A kebab-case name: lowercase words and digits joined by `-`. */
const KebabCasePattern = /^[a-z0-9]+(-[a-z0-9]+)*$/,
  /** A kebab-case name in dot-separated parts, optionally after a leading dot. */
  DottedKebabCasePattern =
    /^\.?[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+(-[a-z0-9]+)*)*$/,
  /** The leading dot of a tool's dot-directory or dotfile (`.storybook`). */
  LeadingDotPattern = /^\./,
  /** A PascalCase name. */
  PascalCasePattern = /^[A-Z][A-Za-z0-9]*$/,
  /** A camelCase name. */
  CamelCasePattern = /^[a-z][A-Za-z0-9]*$/,
  /** A source file's extension, a declaration file's `.d` included. */
  SourceExtensionPattern = /(\.d)?\.(tsx?|mts|cts|jsx?|mjs|cjs)$/,
  /** A JavaScript source file's extension. */
  JavaScriptExtensionPattern = /\.(jsx?|mjs|cjs)$/,
  /** A TSX source file's extension: the files that hold React components. */
  TSXExtensionPattern = /\.tsx$/,
  /** A test file's suffix, after the extension is removed. */
  TestSuffixPattern = /\.test$/,
  /** The separator of a base name's suffixes (`.test`, `.stories`). */
  SuffixSeparator = ".",
  /** A generic base name that says nothing about the file. */
  GenericNamePattern = /^(helpers|misc|stuff)$/,
  /** A numbered or temporary base name (`foo2`, `new-foo`, `foo-old`). */
  NumberedOrTemporaryNamePattern =
    /(^|[-_.])(new|old|tmp|temp|copy|backup)([-_.A-Z]|$)|[a-z][2-9]$/,
  /** A process entry module of the app layout. */
  EntryNamePattern = /^entry-[a-z-]+$/,
  /** A numbered init script of the app layout. */
  InitScriptNamePattern = /^\d\d-[a-z]+-[A-Za-z]+$/,
  /** The modules that would hold a shared logger. */
  SharedLoggerNamePattern =
    /^(logger\.tsx?|log\.ts|logging\.ts|(logger|log|logging)\.(jsx?|mjs|cjs))$/i,
  /** The directory whose children are language tags. */
  LocalesDirName = "locales",
  /** The directory of CLI entry points, named after their commands. */
  BinDirName = "bin",
  /** The directory that holds one React hook per file. */
  HooksDirName = "hooks",
  /** The name of a React hook: `use` followed by a capital. */
  HookNamePattern = /^use[A-Z]/,
  /** The barrel's base name. */
  BarrelName = "index",
  /** The suffix of a module of one subject's constants. */
  ConstantsSuffix = "Constants",
  /** The comment that keeps a file's name; its reason follows. */
  FileNameMarker = "file-name",
  /** The declarations that make a file's primary export a type. */
  TypeDeclarationTypes = [
    "ClassDeclaration",
    "TSInterfaceDeclaration",
    "TSTypeAliasDeclaration",
    "TSEnumDeclaration"
  ],
  /** The declarations of a function. */
  FunctionDeclarationTypes = ["FunctionDeclaration", "TSDeclareFunction"],
  /** The functions whose result is a component: React's and MUI's wrappers. */
  ComponentWrapperNames = ["styled", "memo", "forwardRef", "lazy"],
  /** React's base classes of a class component. */
  ComponentBaseClassNames = ["Component", "PureComponent"],
  /** The expressions that only wrap the value of an initializer. */
  WrappingExpressionTypes = [
    "TSAsExpression",
    "TSSatisfiesExpression",
    "TSNonNullExpression"
  ],
  /** The expressions that are a function. */
  FunctionExpressionTypes = ["ArrowFunctionExpression", "FunctionExpression"],
  /** The extensions an imported module's `.js` specifier stands for, in order. */
  ImportedModuleSuffixes = [".tsx", ".ts", "/index.tsx", "/index.ts"],
  /** The extension a relative import specifier names. */
  SpecifierExtensionPattern = /\.js$/,
  /** Where every finding is reported: the first line of the file. */
  FileStart = { line: 1, column: 0 }

/** True when the directory `name` under `parentName` is not kebab-case. */
function isMisnamedDirectoryName(name, parentName) {
  return (
    !KebabCasePattern.test(name.replace(LeadingDotPattern, "")) &&
    parentName !== LocalesDirName
  )
}

/**
 * The misnamed directories that hold no source file, by the source file that
 * reports them: the first one of the nearest directory that has some.
 */
function readStrayDirectoryPaths(rootDir, scanSubpaths) {
  const files = listSourceFiles(rootDir, scanSubpaths).sort(),
    firstFileUnder = directory =>
      files.find(file => file.startsWith(directory + Path.sep)),
    strays = new Map()

  listSourceDirectoryPaths(rootDir, scanSubpaths)
    .filter(
      directory =>
        isMisnamedDirectoryName(
          Path.basename(directory),
          Path.basename(Path.dirname(directory))
        ) && isNil(firstFileUnder(directory))
    )
    .forEach(directory => {
      let holder = Path.dirname(directory)

      while (isNil(firstFileUnder(holder)) && holder !== rootDir) {
        holder = Path.dirname(holder)
      }

      const reporter = firstFileUnder(holder)

      strays.set(reporter, [...(strays.get(reporter) ?? []), directory])
    })
  return strays
}

/** The exported top-level declarations of `program`: `{ name, node }`. */
function exportedDeclarations(program, sourceCode) {
  return program.body
    .filter(({ type }) => type.startsWith("Export"))
    .map(({ declaration }) => declaration)
    .flatMap(declaration =>
      declaration?.type === "VariableDeclaration"
        ? declaration.declarations.map(({ id }) => ({
            name: id.name ?? sourceCode.getText(id),
            node: id
          }))
        : declaration?.id?.type === "Identifier"
          ? [{ name: declaration.id.name, node: declaration }]
          : []
    )
}

/** True when the ESLint AST `node` holds a JSX element or fragment. */
function rendersJSX(node, visitorKeys) {
  if (isNil(node) || typeof node !== "object") {
    return false
  }
  if (node.type === "JSXElement" || node.type === "JSXFragment") {
    return true
  }
  return (visitorKeys[node.type] ?? []).some(key =>
    [node[key]].flat().some(child => rendersJSX(child, visitorKeys))
  )
}

/** True when the TypeScript AST `node` holds a JSX element or fragment. */
function rendersTSJSX(node) {
  return (
    ts.isJsxElement(node) ||
    ts.isJsxSelfClosingElement(node) ||
    ts.isJsxFragment(node) ||
    (ts.forEachChild(node, child => rendersTSJSX(child) || undefined) ?? false)
  )
}

/** The functions of a module whose body renders JSX, by module file, read once. */
const jsxFunctionsByFile = new Map()

/**
 * The names of the top-level functions of the module `file` (declared, or a
 * const of an arrow or function expression) whose body renders JSX; none when
 * the file does not exist.
 */
function readJSXFunctions(file) {
  if (!jsxFunctionsByFile.has(file)) {
    const names = new Set()

    if (Fs.existsSync(file)) {
      ts.createSourceFile(
        file,
        Fs.readFileSync(file, "utf8"),
        ts.ScriptTarget.Latest,
        true,
        TSXExtensionPattern.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS
      ).statements.forEach(statement => {
        if (
          ts.isFunctionDeclaration(statement) &&
          statement.name &&
          statement.body &&
          rendersTSJSX(statement.body)
        ) {
          names.add(statement.name.text)
        }
        if (ts.isVariableStatement(statement)) {
          statement.declarationList.declarations
            .filter(
              ({ name, initializer }) =>
                ts.isIdentifier(name) &&
                initializer &&
                (ts.isArrowFunction(initializer) ||
                  ts.isFunctionExpression(initializer)) &&
                rendersTSJSX(initializer)
            )
            .forEach(({ name }) => names.add(name.text))
        }
      })
    }
    jsxFunctionsByFile.set(file, names)
  }
  return jsxFunctionsByFile.get(file)
}

/** The names a call's callee is made of: `styled`, `React` and `memo`, ... */
function calleeNames(call) {
  let callee = call.callee

  while (callee.type === "CallExpression") {
    callee = callee.callee
  }
  return callee.type === "MemberExpression"
    ? [callee.object.name, callee.property.name]
    : [callee.name]
}

/**
 * The exported React components of `program`, the `.tsx` file `filename`, by
 * name, in source order (see the rule's description for what a component is).
 */
function exportedComponents(program, filename, visitorKeys) {
  const localFunctions = new Set(
      program.body
        .map(statement =>
          statement.type.startsWith("Export")
            ? statement.declaration
            : statement
        )
        .flatMap(declaration =>
          declaration?.type === "FunctionDeclaration"
            ? [declaration]
            : declaration?.type === "VariableDeclaration"
              ? declaration.declarations
                  .filter(({ init }) =>
                    FunctionExpressionTypes.includes(init?.type)
                  )
                  .map(({ id, init }) => ({ id, body: init }))
              : []
        )
        .filter(({ id, body }) => id && rendersJSX(body, visitorKeys))
        .map(({ id }) => id.name)
    ),
    importedModules = new Map(
      program.body
        .filter(
          ({ type, source }) =>
            type === "ImportDeclaration" && source.value.startsWith(".")
        )
        .flatMap(({ source, specifiers }) =>
          specifiers
            .filter(({ type }) => type === "ImportSpecifier")
            .map(({ local, imported }) => [
              local.name,
              {
                name: imported.name,
                base: Path.join(
                  Path.dirname(filename),
                  source.value.replace(SpecifierExtensionPattern, "")
                )
              }
            ])
        )
    )

  /** True when `name` is a function of the file or of an imported module that renders JSX. */
  function isComponentFactory(name) {
    const imported = importedModules.get(name)

    return (
      localFunctions.has(name) ||
      (isDefined(imported) &&
        ImportedModuleSuffixes.some(suffix =>
          readJSXFunctions(imported.base + suffix).has(imported.name)
        ))
    )
  }

  /** True when the initializer `init` of an exported const makes a component. */
  function isComponentValue(init) {
    if (WrappingExpressionTypes.includes(init?.type)) {
      return isComponentValue(init.expression)
    }
    if (FunctionExpressionTypes.includes(init?.type)) {
      return rendersJSX(init.body, visitorKeys)
    }
    if (init?.type !== "CallExpression") {
      return false
    }
    const names = calleeNames(init)

    return (
      names.some(name => ComponentWrapperNames.includes(name)) ||
      init.arguments.some(
        argument =>
          FunctionExpressionTypes.includes(argument.type) &&
          rendersJSX(argument.body, visitorKeys)
      ) ||
      (init.callee.type === "Identifier" &&
        isComponentFactory(init.callee.name))
    )
  }

  return program.body
    .filter(({ type }) => type === "ExportNamedDeclaration")
    .map(({ declaration }) => declaration)
    .flatMap(declaration =>
      declaration?.type === "VariableDeclaration"
        ? declaration.declarations
            .filter(
              ({ id, init }) =>
                id.type === "Identifier" &&
                PascalCasePattern.test(id.name) &&
                isComponentValue(init)
            )
            .map(({ id }) => id.name)
        : declaration?.type === "FunctionDeclaration" &&
            PascalCasePattern.test(declaration.id?.name ?? "") &&
            rendersJSX(declaration.body, visitorKeys)
          ? [declaration.id.name]
          : declaration?.type === "ClassDeclaration" &&
              PascalCasePattern.test(declaration.id?.name ?? "") &&
              ComponentBaseClassNames.includes(
                declaration.superClass?.name ??
                  declaration.superClass?.property?.name
              )
            ? [declaration.id.name]
            : []
    )
}

/**
 * The rule over the tree under `scanSubpaths` of `rootDir`. Without arguments it
 * reads the workspace.
 */
export function createFileNamingRule({
  rootDir = RootPath,
  scanSubpaths = ScanSubpaths
} = {}) {
  /** The misnamed directories without source files, read on first use. */
  let strayDirectoryPaths = null

  return {
    meta: {
      type: "problem",
      docs: {
        description:
          "Directories are kebab-case and a file is named after what it exports."
      },
      messages: {
        directoryCase:
          "Directory `{{directory}}` is not kebab-case. Rename it in lowercase words joined by `-` (STYLE.md 'Directories — always kebab-case').",
        genericName:
          "`{{name}}` is a generic or numbered/temporary file name. Name the file after its subject and kind (STYLE.md 'Naming Standards').",
        nameCase:
          "`{{name}}` is neither PascalCase nor camelCase. Name the file after its primary export: PascalCase for a class or type, camelCase for functions and constants (STYLE.md 'File names — case follows primary export').",
        missingPrimaryExport:
          "`{{name}}.ts` is PascalCase but exports nothing named `{{name}}`. Export the class or type the file is named after, or rename the file after what it holds (STYLE.md 'File names — case follows primary export').",
        typeInCamelFile:
          "This camelCase file exports the type `{{name}}`. The type wins: rename the file `{{name}}` (STYLE.md 'File names — case follows primary export').",
        oneFunctionFile:
          "This file holds only the function `{{name}}` it is named after. Fold it into its topic file (`<topic>Utils.ts`) (STYLE.md 'File names — case follows primary export').",
        componentFile:
          "`{{name}}.tsx` exports the React component `{{component}}`. A component's file is named after it in PascalCase: rename the file `{{component}}.tsx` (STYLE.md 'File names — case follows primary export').",
        manyComponents:
          "`{{name}}.tsx` exports {{count}} React components ({{components}}). Give each exported component a file of its own, named after it; a helper component only this file's component uses stays unexported (STYLE.md 'File names — case follows primary export').",
        acronymCase:
          "`{{name}}` writes an acronym or a word in the wrong case. Rename the file `{{fixed}}`: an acronym's letters share one case, a word is never in capitals (STYLE.md 'Acronyms').",
        capitalRun:
          "`{{name}}` holds the capital run `{{found}}`, which is no registered acronym. Write it as a word, or register the acronym in scripts/lint/acronym-words.mjs (STYLE.md 'Acronyms').",
        sharedLoggerFile:
          "`{{name}}` is a module for a shared logger. Every file makes its own `const log = getLogger(import.meta.url)`; remove this module, or mark it `// file-name: <reason>` when it is the logging library's own (STYLE.md 'Logging').",
        ...ExceptionMessages
      },
      schema: []
    },
    create(context) {
      const { sourceCode, filename } = context,
        segments = pathSegments(filename, rootDir),
        directories = segments.slice(0, -1),
        base = segments.at(-1),
        name = base.replace(SourceExtensionPattern, ""),
        stem = name.replace(TestSuffixPattern, ""),
        /** The base name before its first `.`: the name the words are read from. */
        wordStem = base.split(SuffixSeparator)[0],
        exception = createExceptionReader(context, FileNameMarker)

      /** Reports `messageId` with `data` on the first line of the file. */
      function report(messageId, data) {
        context.report({ loc: FileStart, messageId, data })
      }

      /** Reports a finding about the exports unless the file keeps its name. */
      function reportExports(messageId, data) {
        if (!exception.coversFile()) {
          report(messageId, data)
        }
      }

      /** Reports each directory on the path, or stray below it, that is not kebab-case. */
      function checkDirectoryNames() {
        strayDirectoryPaths ??= readStrayDirectoryPaths(rootDir, scanSubpaths)
        directories
          .map((directory, index) => ({
            directory: directories.slice(0, index + 1).join("/"),
            misnamed: isMisnamedDirectoryName(directory, directories[index - 1])
          }))
          .filter(({ misnamed }) => misnamed)
          .map(({ directory }) => directory)
          .concat(
            (strayDirectoryPaths.get(filename) ?? []).map(directory =>
              pathSegments(directory, rootDir).join("/")
            )
          )
          .forEach(directory => report("directoryCase", { directory }))
      }

      /** Reports a file whose name does not follow its exports. */
      function checkExports(program) {
        const exported = exportedDeclarations(program, sourceCode),
          names = exported.map(exportedName => exportedName.name),
          pascalName = acronymCasedName(name[0].toUpperCase() + name.slice(1)),
          [only] = exported

        if (PascalCasePattern.test(name)) {
          if (!name.endsWith(ConstantsSuffix) && !names.includes(name)) {
            reportExports("missingPrimaryExport", { name })
          }
          return
        }
        if (
          exported.some(
            ({ name: exportedName, node }) =>
              exportedName === pascalName &&
              TypeDeclarationTypes.includes(node.type)
          )
        ) {
          reportExports("typeInCamelFile", { name: pascalName })
        }
        if (
          exported.length === 1 &&
          only.name === name &&
          FunctionDeclarationTypes.includes(only.node.type) &&
          !(directories.includes(HooksDirName) && HookNamePattern.test(name))
        ) {
          reportExports("oneFunctionFile", { name })
        }
      }

      /** Reports a base name whose acronyms or words are in the wrong case. */
      function checkAcronymCase() {
        const run = nameWords(wordStem).find(
            ({ kind }) => kind === NameWordKind.CapitalRun
          ),
          fixed = acronymCasedName(wordStem)

        if (
          (!PascalCasePattern.test(wordStem) &&
            !CamelCasePattern.test(wordStem)) ||
          directories.includes(BinDirName)
        ) {
          return
        }
        if (isDefined(run)) {
          report("capitalRun", { name: wordStem, found: run.text })
          return
        }
        if (fixed !== wordStem) {
          report("acronymCase", { name: wordStem, fixed })
        }
      }

      /**
       * Reports a `.tsx` file that exports several components, or one it is
       * not named after; true when it reported.
       */
      function checkComponents(program) {
        const components = TSXExtensionPattern.test(base)
            ? exportedComponents(program, filename, sourceCode.visitorKeys)
            : [],
          [component] = components

        if (components.length > 1) {
          report("manyComponents", {
            name,
            count: components.length,
            components: components.map(each => `\`${each}\``).join(", ")
          })
          return true
        }
        if (isDefined(component) && component !== name) {
          reportExports("componentFile", { name, component })
          return true
        }
        return false
      }

      return {
        Program(program) {
          if (directories[0] === "..") {
            return
          }
          checkDirectoryNames()
          if (SharedLoggerNamePattern.test(base)) {
            reportExports("sharedLoggerFile", { name: base })
          }
          if (
            GenericNamePattern.test(stem) ||
            NumberedOrTemporaryNamePattern.test(stem)
          ) {
            report("genericName", { name: stem })
          }
          checkAcronymCase()
          if (
            TestSuffixPattern.test(name) ||
            name === BarrelName ||
            (JavaScriptExtensionPattern.test(base) &&
              DottedKebabCasePattern.test(name))
          ) {
            return
          }
          if (!PascalCasePattern.test(name) && !CamelCasePattern.test(name)) {
            if (
              !EntryNamePattern.test(name) &&
              !InitScriptNamePattern.test(name) &&
              !directories.includes(BinDirName)
            ) {
              reportExports("nameCase", { name })
            }
            return
          }
          if (!checkComponents(program)) {
            checkExports(program)
          }
        }
      }
    }
  }
}

/** The rule over the workspace, as `eslint.config.mjs` registers it. */
export const fileNamingRule = createFileNamingRule()
