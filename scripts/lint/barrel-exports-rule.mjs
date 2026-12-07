/**
 * ESLint rule `standard/barrel-exports` (STYLE.md "Barrel Exports
 * (`index.ts`)"):
 *
 * - a directory under `src/` that holds source files has an `index.ts`. The
 *   finding is reported in the directory's first source file; an
 *   internal-only directory (a package's private modules, a bin or webpack
 *   entry directory) says so there: `// internal-directory: <reason>`;
 * - a barrel under `src/` holds `export * from "./<file>.js"` lines and, at
 *   most, one `export { default } from "./<file>.js"` line (the module's
 *   primary export); every other named re-export is banned;
 * - a barrel's relative specifier carries its extension;
 * - no file re-exports another package wholesale (`export * from "<package>"`).
 */

import Fs from "node:fs"
import Path from "node:path"
import { isNil } from "./predicates.mjs"

import {
  createExceptionReader,
  ExceptionMessages
} from "./lint-exception-comments.mjs"

/** The directory whose subdirectories need barrels. */
const SourceDirName = "src",
  /** The barrel of a directory, in the order looked for. */
  BarrelNames = ["index.ts", "index.tsx"],
  /** A source file that is not a declaration file. */
  SourceFilePattern = /(?<!\.d)\.tsx?$/,
  /** A specifier that names its file's extension. */
  SpecifierExtensionPattern = /\.(js|ts|tsx|jsx)$/,
  /** The comment that lets a directory have no barrel; its reason follows. */
  InternalDirectoryMarker = "internal-directory",
  /** Where a finding about the directory is reported: the first line of the file. */
  FileStart = { line: 1, column: 0 }

/** True when `file` is the first source file of its directory on disk, by name. */
function isFirstSourceFile(file) {
  const directory = Path.dirname(file),
    [first] = Fs.existsSync(directory)
      ? Fs.readdirSync(directory)
          .filter(name => SourceFilePattern.test(name))
          .sort()
      : []

  return first === Path.basename(file)
}

/** The rule `standard/barrel-exports`, as `eslint.config.mjs` registers it. */
export const barrelExportsRule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "A source directory has a barrel of `export * from` lines with extensions."
    },
    messages: {
      missingBarrel:
        "Directory `{{directory}}` has no `index.ts`. Add a barrel of `export * from \"./<file>.js\"` lines and re-export it from the parent barrel (STYLE.md 'Barrel Exports'). An internal-only directory says so in this file: `// internal-directory: <reason>`.",
      barrelStatement:
        'A barrel holds `export * from "./<file>.js"` lines and at most one `export { default } from "./<file>.js"`: no other named re-exports, declarations or logic (STYLE.md \'Barrel Exports\'). Move this statement into a module the barrel re-exports.',
      secondDefaultExport:
        "A barrel re-exports at most one default export, the module's primary one (STYLE.md 'Barrel Exports'). Export the others by name from their modules and re-export them with `export *`.",
      barrelExtension:
        "The barrel specifier `{{specifier}}` has no extension. Write `{{specifier}}.js`, or `{{specifier}}/index.js` for a subdirectory (STYLE.md 'Barrel Exports').",
      packageWildcard:
        "`export * from \"{{specifier}}\"` re-exports another package wholesale. Consumers import from `{{specifier}}` themselves (STYLE.md 'Barrel Exports').",
      ...ExceptionMessages
    },
    schema: []
  },
  create(context) {
    const { filename } = context,
      directory = Path.dirname(filename),
      inSource = filename.split(Path.sep).includes(SourceDirName),
      isBarrel = inSource && BarrelNames.includes(Path.basename(filename)),
      exception = createExceptionReader(context, InternalDirectoryMarker)

    /** True when `statement` is `export * from "…"`, type-only or not. */
    function isWildcardExport({ type, exported }) {
      return type === "ExportAllDeclaration" && isNil(exported)
    }

    /** True when `statement` is `export { default } from "…"` and nothing else. */
    function isDefaultReExport({ type, specifiers, source, exportKind }) {
      return (
        type === "ExportNamedDeclaration" &&
        exportKind !== "type" &&
        !isNil(source) &&
        specifiers.length === 1 &&
        specifiers[0].local.name === "default" &&
        specifiers[0].exported.name === "default"
      )
    }

    return {
      Program(program) {
        if (
          inSource &&
          !BarrelNames.some(name =>
            Fs.existsSync(Path.join(directory, name))
          ) &&
          isFirstSourceFile(filename) &&
          !exception.coversFile()
        ) {
          context.report({
            loc: FileStart,
            messageId: "missingBarrel",
            data: { directory: Path.basename(directory) }
          })
        }
        if (!isBarrel) {
          return
        }
        let defaultCount = 0

        program.body.forEach(statement => {
          const isDefault = isDefaultReExport(statement)

          if (!isDefault && !isWildcardExport(statement)) {
            context.report({ node: statement, messageId: "barrelStatement" })
            return
          }
          if (isDefault) {
            defaultCount += 1
          }
          if (isDefault && defaultCount > 1) {
            context.report({
              node: statement,
              messageId: "secondDefaultExport"
            })
          }

          const specifier = statement.source.value

          if (
            specifier.startsWith(".") &&
            !SpecifierExtensionPattern.test(specifier)
          ) {
            context.report({
              node: statement.source,
              messageId: "barrelExtension",
              data: { specifier }
            })
          }
        })
      },
      ExportAllDeclaration(node) {
        const specifier = node.source.value

        if (
          isWildcardExport(node) &&
          node.exportKind !== "type" &&
          !specifier.startsWith(".")
        ) {
          context.report({
            node,
            messageId: "packageWildcard",
            data: { specifier }
          })
        }
      }
    }
  }
}
