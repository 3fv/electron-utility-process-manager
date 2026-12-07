/**
 * ESLint rule `standard/options-config-defaults` (STYLE.md "Options /
 * Config / Defaults Pattern" and "Required values are an `Input`, not
 * `Options`"). An interface or type alias named `<Name>Options`
 *
 * - has its `<Name>Config` (an interface or type) and its
 *   `create<Name>DefaultOptions` somewhere in the workspace;
 * - has optional members only: a value the caller must supply is a plain
 *   parameter or a field of an `…Input`. Members are the type's own (an
 *   interface's body, the type literals of a type alias); inherited members
 *   are not resolved.
 *
 * An options type that mirrors a shape defined elsewhere (a browser or
 * third-party options object) carries `// options-shape: <reason>` directly
 * above it. Options types imported from another package are not declarations
 * and are not checked.
 *
 * The rule reads the `…Config` and `create…DefaultOptions` names of the
 * workspace's TypeScript files once per ESLint process (a JavaScript file
 * declares no type, and its text names them only inside strings); the linted file's own names are read from
 * the editor's text.
 */

import { isNil } from "./predicates.mjs"

import {
  createExceptionReader,
  ExceptionMessages
} from "./lint-exception-comments.mjs"
import { readSourceTexts, TypeScriptFilePattern } from "./lint-source-files.mjs"

/** An options type's name; its stem is the first group. */
const OptionsNamePattern = /^(\w+)Options$/,
  /** A declared `<Stem>Config`; the stem is the first group. */
  ConfigDeclarationPattern = /\b(?:interface|type) (\w+)Config\b/g,
  /** A named `create<Stem>DefaultOptions`; the stem is the first group. */
  DefaultsNamePattern = /\bcreate(\w+)DefaultOptions\b/g,
  /** The comment that lets an options type mirror another shape; its reason follows. */
  OptionsShapeMarker = "options-shape",
  /** The member kinds that can be required. */
  MemberTypes = ["TSPropertySignature", "TSMethodSignature"]

/** The first group of every match of `pattern` in `text`. */
function stemsIn(text, pattern) {
  return [...text.matchAll(pattern)].map(([, stem]) => stem)
}

/** The workspace's Config and defaults stems, read on first use. */
let workspaceStems = null

/** The stems of the workspace's `<Stem>Config` declarations and `create<Stem>DefaultOptions` names. */
function readWorkspaceStems() {
  if (isNil(workspaceStems)) {
    const texts = [...readSourceTexts()]
      .filter(([file]) => TypeScriptFilePattern.test(file))
      .map(([, text]) => text)

    workspaceStems = {
      configs: new Set(
        texts.flatMap(text => stemsIn(text, ConfigDeclarationPattern))
      ),
      defaults: new Set(
        texts.flatMap(text => stemsIn(text, DefaultsNamePattern))
      )
    }
  }
  return workspaceStems
}

/** The type literals a type alias's type is made of. */
function literalsOf(type) {
  return type.type === "TSTypeLiteral"
    ? [type]
    : type.type === "TSUnionType" || type.type === "TSIntersectionType"
      ? type.types.flatMap(literalsOf)
      : []
}

/** The own members of an options declaration. */
function membersOf(node) {
  return node.type === "TSInterfaceDeclaration"
    ? node.body.body
    : literalsOf(node.typeAnnotation).flatMap(({ members }) => members)
}

/** The rule `standard/options-config-defaults`, as `eslint.config.mjs` registers it. */
export const optionsConfigDefaultsRule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "An Options type has its Config and default factory, and optional members only."
    },
    messages: {
      missingCompanions:
        "`{{name}}` has no {{missing}}. Declare `interface {{stem}}Config extends Required<{{name}}> {}` and `create{{stem}}DefaultOptions()`, merged with lodash `defaults` (STYLE.md 'Options / Config / Defaults Pattern'); a type that mirrors a shape defined elsewhere says so: `// options-shape: <reason>`.",
      requiredMember:
        "`{{name}}` has required members ({{members}}). An option is optional and has a default; a value the caller must supply is a plain parameter or a field of an `…Input` (STYLE.md 'Required values are an Input, not Options'). A type that mirrors a shape defined elsewhere says so: `// options-shape: <reason>`.",
      ...ExceptionMessages
    },
    schema: []
  },
  create(context) {
    const { sourceCode } = context,
      { configs, defaults } = readWorkspaceStems(),
      fileConfigs = stemsIn(sourceCode.text, ConfigDeclarationPattern),
      fileDefaults = stemsIn(sourceCode.text, DefaultsNamePattern),
      exception = createExceptionReader(context, OptionsShapeMarker)

    /** Reports the options declaration `node` when its companions are missing or a member is required. */
    function check(node) {
      const [name, stem] = OptionsNamePattern.exec(node.id.name) ?? []

      if (isNil(name) || exception.covers(node)) {
        return
      }

      const missing = [
          configs.has(stem) || fileConfigs.includes(stem)
            ? []
            : [`\`${stem}Config\``],
          defaults.has(stem) || fileDefaults.includes(stem)
            ? []
            : [`\`create${stem}DefaultOptions\``]
        ].flat(),
        required = membersOf(node)
          .filter(
            ({ type, optional }) => MemberTypes.includes(type) && !optional
          )
          .map(({ key }) => sourceCode.getText(key))

      if (missing.length > 0) {
        context.report({
          node: node.id,
          messageId: "missingCompanions",
          data: { name, stem, missing: missing.join(" and no ") }
        })
      }
      if (required.length > 0) {
        context.report({
          node: node.id,
          messageId: "requiredMember",
          data: { name, members: required.join(", ") }
        })
      }
    }

    return {
      TSInterfaceDeclaration: check,
      TSTypeAliasDeclaration: check
    }
  }
}
