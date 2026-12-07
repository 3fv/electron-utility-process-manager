/**
 * ESLint rule `standard/no-duplicate-enum`
 * (`STYLE.md 'Enums'`): an enum is declared once.
 * Reports an enum when another enum of the workspace has
 *
 * - the same name, wherever it is declared, or
 * - the same set of member values (2 or more members) under another name:
 *   an `ExitCode` and a `MainExitCode` with the same members are one enum
 *   declared twice, or
 * - every one of its member values (2 or more members) among its own: a
 *   partial copy is still a copy, and the narrower set is a type derived from
 *   the wider enum, not a second enum.
 *
 * An enum that must repeat another is preceded by a
 * `// duplicate-enum:ignore: <reason>` comment; the reason is mandatory.
 *
 * The rule reads every enum of the workspace once per ESLint process, so a
 * file is checked against all the others whichever files are being linted.
 */

import { isDefined, isNil } from "./predicates.mjs"

import {
  describeLocation,
  hasIgnoreReason,
  leadingComments,
  listSourceFiles,
  readEnumDeclarations
} from "./lint-source-files.mjs"

/** The fewest members an enum must have to be compared by its member values. */
const SameValuesMinMembers = 2,
  /** What joins member values into the key enums are compared by. */
  ValueSeparator = "\u0000",
  /** The comment that lets an enum repeat another; its reason follows. */
  IgnorePattern = /duplicate-enum:ignore(.*)$/m

/** Every enum declared in `file`: name, place, sorted member values, ignore state. */
function readEnums(file) {
  const { sourceFile, declarations } = readEnumDeclarations(file)

  return declarations.map(node => {
    const ignore = IgnorePattern.exec(leadingComments(node, sourceFile)),
      { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart())

    return {
      name: node.name.text,
      file,
      line: line + 1,
      ignored: isDefined(ignore),
      hasReason: isDefined(ignore) && hasIgnoreReason(ignore[1]),
      values: node.members
        .map(member => (member.initializer ?? member.name).getText(sourceFile))
        .sort()
    }
  })
}

/** `enums` by `keyOf(enum)`. */
function indexBy(enums, keyOf) {
  const index = new Map()

  enums.forEach(declared => {
    const key = keyOf(declared)

    index.set(key, [...(index.get(key) ?? []), declared])
  })
  return index
}

/** The workspace's enums, read on first use. */
let workspaceEnums = null

/** The workspace's enums, by name and by place, and those compared by their values. */
function readWorkspaceEnums() {
  if (isNil(workspaceEnums)) {
    const enums = listSourceFiles()
      .flatMap(readEnums)
      .filter(({ ignored, hasReason }) => !(ignored && hasReason))

    workspaceEnums = {
      byName: indexBy(enums, ({ name }) => name),
      byPlace: indexBy(enums, ({ file, line }) => placeKey(file, line)),
      compared: enums.filter(
        ({ values }) => values.length >= SameValuesMinMembers
      )
    }
  }
  return workspaceEnums
}

/** The key of the enum declared at `file`:`line`. */
function placeKey(file, line) {
  return `${file}${ValueSeparator}${line}`
}

/** True when every value of `narrow` is a value of `wide`. */
function isWithin(narrow, wide) {
  return narrow.values.every(value => wide.values.includes(value))
}

/** The other declarations in `declarations`: not the one at `file`:`line`. */
function others(declarations, file, line) {
  return (declarations ?? []).filter(
    declared => !(declared.file === file && declared.line === line)
  )
}

/** `Name (file:line), ...` */
function describeAll(declarations) {
  return declarations
    .map(({ name, file, line }) => `${name} (${describeLocation(file, line)})`)
    .join(", ")
}

/** The rule `standard/no-duplicate-enum`, as `eslint.config.mjs` registers it. */
export const noDuplicateEnumRule = {
  meta: {
    type: "problem",
    docs: { description: "An enum is declared once in the workspace." },
    messages: {
      sameName:
        "Enum `{{name}}` is declared again: {{others}}. Keep one declaration and import it.",
      sameValues:
        "Enum `{{name}}` has the same members as {{others}}. They are one enum: keep one declaration and import it.",
      partialCopy:
        "Every member of enum `{{name}}` is a member of {{others}}. A partial copy is a copy: derive a type from that enum's members instead of declaring them again.",
      ignoreWithoutReason:
        "`duplicate-enum:ignore` must state why: `// duplicate-enum:ignore: <reason>`."
    },
    schema: []
  },
  create(context) {
    const { byName, byPlace, compared } = readWorkspaceEnums(),
      { sourceCode, filename } = context

    return {
      TSEnumDeclaration(node) {
        const ignore = IgnorePattern.exec(
            sourceCode
              .getCommentsBefore(
                node.parent.type.startsWith("Export") ? node.parent : node
              )
              .map(({ value }) => value)
              .join("\n")
          ),
          { line } = node.loc.start,
          name = node.id.name

        if (isDefined(ignore)) {
          if (!hasIgnoreReason(ignore[1])) {
            context.report({ node: node.id, messageId: "ignoreWithoutReason" })
          }
          return
        }

        const [declared] = byPlace.get(placeKey(filename, line)) ?? [],
          sameName = others(byName.get(name), filename, line),
          candidates =
            declared?.values.length >= SameValuesMinMembers
              ? compared.filter(
                  other => other !== declared && other.name !== name
                )
              : [],
          sameValues = candidates.filter(
            other =>
              other.values.length === declared.values.length &&
              isWithin(declared, other)
          ),
          wider = candidates.filter(
            other =>
              other.values.length > declared.values.length &&
              isWithin(declared, other)
          )

        if (sameName.length > 0) {
          context.report({
            node: node.id,
            messageId: "sameName",
            data: { name, others: describeAll(sameName) }
          })
        }
        if (sameValues.length > 0) {
          context.report({
            node: node.id,
            messageId: "sameValues",
            data: { name, others: describeAll(sameValues) }
          })
        }
        if (wider.length > 0) {
          context.report({
            node: node.id,
            messageId: "partialCopy",
            data: { name, others: describeAll(wider) }
          })
        }
      }
    }
  }
}
