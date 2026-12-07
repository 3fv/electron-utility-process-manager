/**
 * ESLint rule `standard/no-quoted-internal-name`
 * (`STYLE.md 'Internal names need no quotes'`,
 * `STYLE.md 'Enums'`): a name this workspace
 * defines is a valid identifier, so it is read without quotes
 * (`GatewayServerFrameType.TaskStateChanged`, never
 * `GatewayServerFrameType["task.state_changed"]`).
 * An enum member is PascalCase; another name (a key, an id) is lower camel
 * case.
 *
 * Reported, unless the value is defined outside this workspace:
 *
 * - an enum member whose name is not PascalCase (a capital first, then letters
 *   and digits), or whose string value is not its name (an internal enum maps
 *   `Member = "Member"`). A member in capitals (`URL`, `S2S`) is PascalCase
 *   here: whether its capitals spell registered acronyms is the finding of
 *   `standard/acronym-case` (`STYLE.md 'Acronyms'`), so
 *   a member is not reported twice;
 * - a property, field or method whose key needs quotes, in an object literal,
 *   a class, an interface or a type;
 * - a member read through a quoted key (`value["a.b"]`).
 *
 * A value defined outside this workspace (a protocol of another product, an
 * HTTP header, an npm package name, a DOM attribute, a file-format tag) keeps
 * its spelling. Its declaration says so with `// external-value: <reason>`
 * directly above the enum, the member, the property or the statement; the
 * reason is mandatory and names who defines the value (the marker is read by
 * `createExternalValueReader`, as every rule reads it). Members of an enum
 * marked this way are read with quotes anywhere without a second comment.
 *
 * A file name is never an enum member, because its value cannot be its name:
 * file names are constants of a constants namespace
 * (`export namespace ConfigConstants { export const ConfigFile = "config.yaml" }`),
 * so an enum of file names is reported like any value that is not its member's
 * name.
 *
 * The rule reads every enum of the workspace once per ESLint process to know
 * which enums hold external values; an enum marked in the linted file counts
 * from its declaration on.
 */

import { isDefined } from "./predicates.mjs"

import {
  createExternalValueReader,
  ExternalValueMessages
} from "./lint-exception-comments.mjs"
import {
  leadingComments,
  listSourceFiles,
  readEnumDeclarations
} from "./lint-source-files.mjs"

/** A name that is read without quotes. */
const IdentifierPattern = /^[A-Za-z_$][A-Za-z0-9_$]*$/,
  /**
   * An enum member's name: UPPER_SNAKE_CASE (`NOT_RUNNING`) or lower_snake_case
   * (`not_running`), letters and digits only between single underscores. A
   * one-word member is either (`PENDING`, `trace`).
   */
  EnumMemberNamePattern =
    /^(?:[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*|[a-z][a-z0-9]*(?:_[a-z0-9]+)*)$/,
  /** The comment that marks a value defined outside this workspace. */
  ExternalPattern = /external-value/

/** The names of the enums in `file` that are marked as holding external values. */
function readExternalEnumNames(file) {
  const { sourceFile, declarations } = readEnumDeclarations(file)

  return declarations
    .filter(node => ExternalPattern.test(leadingComments(node, sourceFile)))
    .map(node => node.name.text)
}

/** The workspace's external enum names, read on first use. */
let externalEnumNames = null

/** The names of the workspace's external enums, read once per process. */
function readWorkspaceExternalEnumNames() {
  externalEnumNames ??= new Set(
    listSourceFiles().flatMap(readExternalEnumNames)
  )
  return externalEnumNames
}

/** The name a member read ends with: `B` of `A.B["x"]`, `A` of `A["x"]`. */
function objectName({ object }) {
  return object.type === "Identifier"
    ? object.name
    : object.type === "MemberExpression" &&
        !object.computed &&
        object.property.type === "Identifier"
      ? object.property.name
      : null
}

/** True when `node` is a string literal that is not an identifier. */
function isQuotedName(node) {
  return (
    node?.type === "Literal" &&
    typeof node.value === "string" &&
    !IdentifierPattern.test(node.value)
  )
}

/** The rule `standard/no-quoted-internal-name`, as `eslint.config.mjs` registers it. */
export const noQuotedInternalNameRule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "A name this workspace defines is an identifier and is read without quotes."
    },
    messages: {
      memberNotSnakeCase:
        "Enum member `{{name}}` is neither UPPER_SNAKE_CASE nor lower_snake_case. A member this package defines is written `NOT_RUNNING` or `not_running`; a value defined elsewhere is marked `// external-value: <reason>`.",
      valueNotMember:
        'Enum member `{{name}}` has the value `{{value}}`, which is not its name. An internal enum maps `Member = "Member"`; a value defined elsewhere is marked `// external-value: <reason>`; a file name is a constant of a constants namespace, not an enum member.',
      quotedKey:
        "Key `{{name}}` needs quotes. A key this workspace defines is an identifier in lower camel case; a key defined elsewhere is marked `// external-value: <reason>`.",
      quotedAccess:
        '`["{{name}}"]` reads a member through a quoted key. A name this workspace defines is an identifier; a name defined elsewhere belongs to an enum marked `// external-value: <reason>`.',
      ...ExternalValueMessages
    },
    schema: []
  },
  create(context) {
    const { markerOf, isExternal, checkMarker } =
        createExternalValueReader(context),
      workspaceExternalEnums = readWorkspaceExternalEnumNames(),
      /** External enums declared in this file, as it is now in the editor. */
      fileExternalEnums = new Set()

    /** Reports the quoted key of a property, field or method. */
    function checkKey(node) {
      checkMarker(node)
      if (!node.computed && isQuotedName(node.key) && !isExternal(node)) {
        context.report({
          node: node.key,
          messageId: "quotedKey",
          data: { name: node.key.value }
        })
      }
    }

    /** True when `name` is an enum marked as holding external values. */
    function isExternalEnum(name) {
      return workspaceExternalEnums.has(name) || fileExternalEnums.has(name)
    }

    return {
      TSEnumDeclaration(node) {
        checkMarker(node)
        if (isDefined(markerOf(node))) {
          fileExternalEnums.add(node.id.name)
        }
      },
      VariableDeclaration: checkMarker,
      TSTypeAliasDeclaration: checkMarker,
      TSInterfaceDeclaration: checkMarker,
      TSEnumMember(node) {
        checkMarker(node)
        if (isExternal(node)) {
          return
        }
        const name =
            node.id.type === "Identifier" ? node.id.name : node.id.value,
          value = node.initializer?.value

        if (!EnumMemberNamePattern.test(name)) {
          context.report({
            node: node.id,
            messageId: "memberNotSnakeCase",
            data: { name }
          })
          return
        }
        if (typeof value === "string" && value !== name) {
          context.report({
            node: node.initializer,
            messageId: "valueNotMember",
            data: { name, value }
          })
        }
      },
      Property: checkKey,
      PropertyDefinition: checkKey,
      MethodDefinition: checkKey,
      TSPropertySignature: checkKey,
      TSMethodSignature: checkKey,
      MemberExpression(node) {
        if (
          node.computed &&
          isQuotedName(node.property) &&
          !isExternalEnum(objectName(node)) &&
          !isExternal(node)
        ) {
          context.report({
            node: node.property,
            messageId: "quotedAccess",
            data: { name: node.property.value }
          })
        }
      }
    }
  }
}
