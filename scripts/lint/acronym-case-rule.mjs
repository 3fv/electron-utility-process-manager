/**
 * ESLint rule `standard/acronym-case`
 * (`STYLE.md 'Acronyms'`): an acronym's letters share one
 * case. In a PascalCase position they are all capitals (`UITheme`,
 * `IPCChannel`); as the first word of a lower-camel name they are all lower
 * case (`uiTheme`, `apiKey`), and after it all capitals (`gatewayURL`). A
 * plural keeps a lower-case `s` (`dataURLs`), digits stay with their acronym
 * (`PCM16`, `S2S`) and adjacent acronyms stand together (`OpenAIGA`). A word
 * is never written in capitals (`sessionId`, never `sessionID`).
 *
 * The rule checks every name the file declares: variable and constant
 * bindings (also the target of a renaming destructure `{ a: b }`), functions,
 * classes, interfaces, type aliases, type parameters, enums and their members,
 * namespaces, class members, interface and type-literal members, object
 * literal keys written as identifiers, parameters, the local of a default or a
 * namespace import, and the new name of an import or export `as`. It does not
 * check a reference, a shorthand property or destructuring (`{ x }`) and an
 * import or export of the same name (each repeats a name declared elsewhere),
 * a quoted or computed key, and a name that is not made of words (snake_case,
 * kebab-case, UPPER_SNAKE). The words of a name are those of `nameWords` of
 * `acronym-words.mjs`, the one registry and word splitter.
 *
 * Reported, once per name and at the name, for its first word that is wrong:
 *
 * - a registered acronym written in another case (`gatewayUrl`, `IpcChannel`);
 * - a word that is no acronym written in capitals (`sessionID`, `OK`);
 * - a run of capitals that is no registered acronym (`XYZ`): it is written as
 *   a word, or the acronym is registered in `acronym-words.mjs`.
 *
 * A name another system defines keeps its spelling: its declaration carries
 * `// external-value: <reason>` directly above it, or above the statement,
 * interface, enum, class member or object-literal property that holds it, as
 * `standard/no-quoted-internal-name` reads the marker. Above a container
 * (an enum, interface, class, namespace, type alias, or a variable whose value
 * is an object literal) the marker exempts the members and keys it holds, not
 * the container's own name, which is the workspace's: a `UrlScheme` enum of
 * external scheme names is still `URLScheme`. Above a leaf (a member, a
 * property, a key, a variable, a parameter) it exempts that name. A marker
 * without a reason over a reported name is reported. The hand-written typings
 * of external packages (`types/**`) are linted like every file and carry the
 * marker. There is no autofix: the references of a name live in other files.
 */

import { isDefined, isNil } from "./predicates.mjs"

import { acronymCasedName, NameWordKind, nameWords } from "./acronym-words.mjs"
import {
  commentHost,
  createExternalValueReader,
  ExternalValueMessages
} from "./lint-exception-comments.mjs"

/** The rule file the messages point at. */
const RuleFile = "STYLE.md 'Acronyms'",
  /** The message of each kind of wrong word, by `NameWordKind`. */
  MessageIdsByWordKind = {
    [NameWordKind.Acronym]: "acronymCase",
    [NameWordKind.CapitalWord]: "capitalWord",
    [NameWordKind.CapitalRun]: "capitalRun"
  },
  /** The function-like nodes whose parameters are declared names. */
  FunctionTypes = [
    "FunctionDeclaration",
    "FunctionExpression",
    "ArrowFunctionExpression",
    "TSDeclareFunction",
    "TSEmptyBodyFunctionExpression",
    "TSMethodSignature",
    "TSCallSignatureDeclaration",
    "TSConstructSignatureDeclaration",
    "TSFunctionType",
    "TSConstructorType",
    "TSIndexSignature"
  ],
  /** The declarations whose `id` is the declared name. */
  NamedDeclarationTypes = [
    "FunctionDeclaration",
    "FunctionExpression",
    "TSDeclareFunction",
    "ClassDeclaration",
    "ClassExpression",
    "TSInterfaceDeclaration",
    "TSTypeAliasDeclaration",
    "TSEnumDeclaration",
    "TSEnumMember",
    "TSModuleDeclaration",
    "TSImportEqualsDeclaration"
  ],
  /** The members whose `key` is the declared name. */
  MemberTypes = [
    "PropertyDefinition",
    "MethodDefinition",
    "AccessorProperty",
    "TSAbstractPropertyDefinition",
    "TSAbstractMethodDefinition",
    "TSAbstractAccessorProperty",
    "TSPropertySignature",
    "TSMethodSignature"
  ],
  /** Every node that declares a name by its `id`, its parameters or its `key`. */
  DeclarationTypes = [
    ...new Set([...NamedDeclarationTypes, ...FunctionTypes, ...MemberTypes])
  ],
  /** The declarations whose name is a container's: what they hold is their members and keys. */
  ContainerTypes = [
    "TSEnumDeclaration",
    "TSInterfaceDeclaration",
    "ClassDeclaration",
    "ClassExpression",
    "TSModuleDeclaration",
    "TSTypeAliasDeclaration"
  ],
  /** The value that makes a variable a container: an object literal. */
  ContainerInitType = "ObjectExpression",
  /** The statement that holds a variable declarator. */
  VariableDeclarationType = "VariableDeclaration",
  /** The root of a file, whose leading comments are those of its first statement. */
  ProgramType = "Program",
  /** An UPPER_SNAKE_CASE enum member name (`NOT_RUNNING`, `PENDING`). */
  UpperSnakeMemberPattern = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/,
  /** The kinds of a member's key that are names: an identifier and `#private`. */
  KeyNameTypes = ["Identifier", "PrivateIdentifier"],
  /** The name nodes each kind of binding pattern declares; a shorthand destructuring declares none. */
  PatternNamesByType = {
    Identifier: pattern => [pattern],
    AssignmentPattern: pattern => patternNames(pattern.left),
    RestElement: pattern => patternNames(pattern.argument),
    TSParameterProperty: pattern => patternNames(pattern.parameter),
    ArrayPattern: pattern => pattern.elements.flatMap(patternNames),
    ObjectPattern: pattern =>
      pattern.properties.flatMap(property =>
        property.type === "RestElement"
          ? patternNames(property)
          : property.shorthand
            ? []
            : patternNames(property.value)
      )
  }

/** The name nodes the binding pattern `pattern` declares. */
function patternNames(pattern) {
  return PatternNamesByType[pattern?.type]?.(pattern) ?? []
}

/** The identifiers of a declared name: one, or each part of `A.B`. */
function idNames(id) {
  return id?.type === "TSQualifiedName"
    ? [...idNames(id.left), ...idNames(id.right)]
    : id?.type === "Identifier"
      ? [id]
      : []
}

/** The name of the specifier part `node`: an identifier or a string. */
function specifierName(node) {
  return node.type === "Identifier" ? node.name : node.value
}

/**
 * The finding of `name`, or null: the message and its data for the first word
 * the convention writes otherwise.
 */
export function acronymCaseFinding(name) {
  const word = nameWords(name).find(
    ({ kind, text, fixed }) =>
      kind === NameWordKind.CapitalRun ||
      kind === NameWordKind.CapitalWord ||
      (kind === NameWordKind.Acronym && text !== fixed)
  )

  return isNil(word)
    ? null
    : {
        messageId: MessageIdsByWordKind[word.kind],
        data: {
          name,
          acronym: word.acronym,
          word: word.word,
          found: word.text,
          fixed: acronymCasedName(name)
        }
      }
}

/** The rule `standard/acronym-case`, as `eslint.config.mjs` registers it. */
export const acronymCaseRule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "An acronym's letters share one case, and a word is never written in capitals."
    },
    messages: {
      acronymCase: `\`{{name}}\` writes the acronym \`{{acronym}}\` as \`{{found}}\`; the name is \`{{fixed}}\` (${RuleFile}).`,
      capitalWord: `\`{{name}}\` writes the word \`{{word}}\` in capitals; the name is \`{{fixed}}\` (${RuleFile}).`,
      capitalRun: `\`{{name}}\` holds the capital run \`{{found}}\`, which is no registered acronym: write it as a word, or register the acronym in scripts/lint/acronym-words.mjs (${RuleFile}).`,
      ...ExternalValueMessages
    },
    schema: []
  },
  create(context) {
    const externalValues = createExternalValueReader(context)

    /** The container whose own name `node` is, or null. */
    function containerNamedBy(node) {
      const { parent } = node

      return parent.id === node &&
        (ContainerTypes.includes(parent.type) ||
          parent.init?.type === ContainerInitType)
        ? parent
        : null
    }

    /**
     * True when a marker covers the own name of `container`: only a marker
     * above what holds the container, never its own (which is its members').
     */
    function coversContainerName(container) {
      const statement =
          container.parent.type === VariableDeclarationType
            ? container.parent
            : container,
        holder = commentHost(statement).parent

      externalValues.checkMarker(statement)
      return holder.type !== ProgramType && externalValues.covers(holder)
    }

    /** Reports the name node `node` when its name breaks the convention. */
    function check(node) {
      // An UPPER_SNAKE_CASE enum member is written in capitals by the enum
      // convention (STYLE.md 'Enums'), so its words are no acronyms to judge.
      if (
        node.parent?.type === "TSEnumMember" &&
        UpperSnakeMemberPattern.test(node.name)
      ) {
        return
      }
      const finding = acronymCaseFinding(node.name),
        container = isNil(finding) ? null : containerNamedBy(node)

      if (
        isDefined(finding) &&
        !(isNil(container)
          ? externalValues.covers(node)
          : coversContainerName(container))
      ) {
        context.report({ node, ...finding })
      }
    }

    /** Checks the names `node` declares by its `id`, its parameters and its `key`. */
    function checkDeclaration(node) {
      const parameters = node.params ?? node.parameters ?? []

      idNames(node.id).forEach(check)
      parameters.flatMap(patternNames).forEach(check)
      if (
        MemberTypes.includes(node.type) &&
        !node.computed &&
        KeyNameTypes.includes(node.key?.type)
      ) {
        check(node.key)
      }
    }

    return {
      ...Object.fromEntries(
        DeclarationTypes.map(type => [type, checkDeclaration])
      ),
      VariableDeclarator(node) {
        patternNames(node.id).forEach(check)
      },
      CatchClause(node) {
        patternNames(node.param).forEach(check)
      },
      TSTypeParameter(node) {
        idNames(node.name).forEach(check)
      },
      Property(node) {
        if (
          node.parent.type === "ObjectExpression" &&
          !node.shorthand &&
          !node.computed &&
          node.key.type === "Identifier"
        ) {
          check(node.key)
        }
      },
      ImportDefaultSpecifier(node) {
        check(node.local)
      },
      ImportNamespaceSpecifier(node) {
        check(node.local)
      },
      ImportSpecifier(node) {
        if (specifierName(node.imported) !== node.local.name) {
          check(node.local)
        }
      },
      ExportSpecifier(node) {
        if (
          node.exported.type === "Identifier" &&
          specifierName(node.local) !== node.exported.name
        ) {
          check(node.exported)
        }
      },
      ExportAllDeclaration(node) {
        if (node.exported?.type === "Identifier") {
          check(node.exported)
        }
      }
    }
  }
}
