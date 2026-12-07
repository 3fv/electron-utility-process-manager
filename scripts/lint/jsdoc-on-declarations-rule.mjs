/**
 * ESLint rule `standard/jsdoc-on-declarations` (STYLE.md "General
 * Conventions", JSDoc on every symbol and member): a declaration has a
 * `/** *\/` block directly above it. Checked:
 *
 * - at module and namespace level, exported or not: functions, classes,
 *   interfaces, type aliases, enums, namespaces and every declarator of a
 *   variable statement (the first declarator may use the statement's block,
 *   each later one of a joined `const` needs its own);
 * - in classes, whatever their modifiers: properties, constructor parameter
 *   properties (their own block, or a `@param` tag of the constructor's),
 *   methods, constructors and accessors;
 * - in interfaces, and in a type literal that is a type alias's type: property,
 *   method, call, construct and index signatures;
 * - every enum member;
 * - functions, classes, interfaces, type aliases and enums declared inside a
 *   function body.
 *
 * Not checked: variables inside a function body (the one exemption STYLE.md
 * names), parameters that are not constructor parameter properties, the
 * properties of object literals (the members of the literal's type carry the
 * JSDoc), the later signatures of an overload group, a setter whose getter has
 * the same name, and `declare global` / `declare module "x"` blocks.
 */

/** The functions whose bodies hold local variables. */
const FunctionBodyTypes = [
    "FunctionDeclaration",
    "FunctionExpression",
    "ArrowFunctionExpression"
  ],
  /** Declarations checked wherever they stand. */
  DeclarationTypes = [
    "ClassDeclaration",
    "TSInterfaceDeclaration",
    "TSTypeAliasDeclaration",
    "TSEnumDeclaration",
    "TSEnumMember",
    "PropertyDefinition",
    "TSAbstractPropertyDefinition",
    "AccessorProperty",
    "TSAbstractAccessorProperty"
  ],
  /** The declarations of a function, an overload signature included. */
  FunctionDeclarationTypes = ["FunctionDeclaration", "TSDeclareFunction"],
  /** The methods of a class, abstract ones included. */
  MethodTypes = ["MethodDefinition", "TSAbstractMethodDefinition"],
  /** The members of an interface or a type alias's type literal. */
  SignatureTypes = [
    "TSPropertySignature",
    "TSMethodSignature",
    "TSCallSignatureDeclaration",
    "TSConstructSignatureDeclaration",
    "TSIndexSignature"
  ],
  /** The types between a type alias and the type literals that are its type. */
  CompositeTypes = ["TSUnionType", "TSIntersectionType"],
  /** The loops whose head declares a variable that is no variable statement. */
  LoopTypes = ["ForStatement", "ForInStatement", "ForOfStatement"],
  /** What precedes a parameter's name in a JSDoc `@param` tag, with its optional type. */
  ParameterTagPrefix = "@param\\s+(?:\\{[^}]*\\}\\s*)?",
  /** The kind of a getter. */
  GetterKind = "get",
  /** The kind of a setter. */
  SetterKind = "set",
  /** The kind of a `declare global` block. */
  GlobalModuleKind = "global"

/** The node `node`'s leading comments belong to: its export wrapper when it has one. */
function exportHost(node) {
  return node.parent.type.startsWith("Export") ? node.parent : node
}

/** The declaration a statement holds: the one inside an export wrapper. */
function declarationOf(statement) {
  return statement?.type.startsWith("Export")
    ? statement.declaration
    : statement
}

/** The statements or members `node` stands among. */
function siblingsOf(node) {
  const { body } = node.parent

  return Array.isArray(body) ? body : []
}

/** The rule `standard/jsdoc-on-declarations`, as `eslint.config.mjs` registers it. */
export const jsdocOnDeclarationsRule = {
  meta: {
    type: "problem",
    docs: {
      description: "Every declaration and member has a JSDoc block above it."
    },
    messages: {
      missingJsdoc:
        "`{{name}}` has no JSDoc. Add a `/** … */` block directly above it that says what it is (STYLE.md 'General Conventions': JSDoc on every symbol and member)."
    },
    schema: []
  },
  create(context) {
    const { sourceCode } = context

    /** The JSDoc blocks between the previous token and `node`. */
    function jsdocBlocksBefore(node) {
      return sourceCode
        .getCommentsBefore(node)
        .filter(({ type, value }) => type === "Block" && value.startsWith("*"))
    }

    /** True when a `/** *\/` block stands between the previous token and `node`. */
    function hasJsdocBefore(node) {
      return jsdocBlocksBefore(node).length > 0
    }

    /** True when `node`, its export wrapper or its first decorator has a JSDoc block. */
    function hasJsdoc(node) {
      return [
        node,
        exportHost(node),
        ...(node.decorators ?? []).slice(0, 1)
      ].some(hasJsdocBefore)
    }

    /** True when the constructor's JSDoc describes the parameter property `node` with `@param`. */
    function hasParameterTag(node) {
      const { parameter } = node,
        { left: named = parameter } = parameter,
        { name } = named,
        tag = new RegExp(`${ParameterTagPrefix}${name}\\b`)

      return jsdocBlocksBefore(node.parent.parent).some(({ value }) =>
        tag.test(value)
      )
    }

    /** The name of a declaration or member, as written. */
    function nameOf(node) {
      const name = node.id ?? node.key ?? node.parameter ?? node

      return name.name ?? sourceCode.getText(name).split("\n")[0]
    }

    /** True when `node` is inside a function body. */
    function isLocal(node) {
      return sourceCode
        .getAncestors(node)
        .some(({ type }) => FunctionBodyTypes.includes(type))
    }

    /** True when `node` continues the overload group of the declaration before it. */
    function continuesOverload(node, types) {
      const host = exportHost(node),
        siblings = siblingsOf(host),
        previous = declarationOf(siblings[siblings.indexOf(host) - 1])

      return (
        types.includes(previous?.type) &&
        previous.kind === node.kind &&
        nameOf(previous) === nameOf(node)
      )
    }

    /** True when `node` is a setter documented through the getter of the same name beside it. */
    function isSetterOfGetter(node) {
      return (
        node.kind === SetterKind &&
        siblingsOf(node).some(
          member =>
            member.kind === GetterKind && nameOf(member) === nameOf(node)
        )
      )
    }

    /** True when the type literal `literal` is (part of) a type alias's type. */
    function isAliasType(literal) {
      let container = literal.parent

      while (CompositeTypes.includes(container.type)) {
        container = container.parent
      }
      return container.type === "TSTypeAliasDeclaration"
    }

    /** Reports `node` when neither it nor its export wrapper or first decorator has a JSDoc block. */
    function check(node) {
      if (!hasJsdoc(node)) {
        context.report({
          node: node.id ?? node.key ?? node,
          messageId: "missingJsdoc",
          data: { name: nameOf(node) }
        })
      }
    }

    /** Checks a function, except an overload that continues the signatures above it. */
    function checkFunction(node) {
      if (!continuesOverload(node, FunctionDeclarationTypes)) {
        check(node)
      }
    }

    /** Checks a method, except a continued overload and the setter of a getter. */
    function checkMethod(node) {
      if (!continuesOverload(node, MethodTypes) && !isSetterOfGetter(node)) {
        check(node)
      }
    }

    /** Checks a member of an interface or of a type alias's type literal. */
    function checkSignature(node) {
      if (
        (node.parent.type === "TSInterfaceBody" ||
          (node.parent.type === "TSTypeLiteral" && isAliasType(node.parent))) &&
        !isSetterOfGetter(node)
      ) {
        check(node)
      }
    }

    return {
      ...Object.fromEntries(DeclarationTypes.map(type => [type, check])),
      ...Object.fromEntries(
        FunctionDeclarationTypes.map(type => [type, checkFunction])
      ),
      ...Object.fromEntries(MethodTypes.map(type => [type, checkMethod])),
      ...Object.fromEntries(SignatureTypes.map(type => [type, checkSignature])),
      TSParameterProperty(node) {
        if (!hasParameterTag(node)) {
          check(node)
        }
      },
      TSModuleDeclaration(node) {
        if (node.kind !== GlobalModuleKind && node.id.type !== "Literal") {
          check(node)
        }
      },
      VariableDeclaration(node) {
        if (LoopTypes.includes(node.parent.type) || isLocal(node)) {
          return
        }

        const [first] = node.declarations

        node.declarations
          .filter(
            declarator =>
              !hasJsdocBefore(declarator) &&
              !(declarator === first && hasJsdoc(node))
          )
          .forEach(declarator =>
            context.report({
              node: declarator.id,
              messageId: "missingJsdoc",
              data: { name: nameOf(declarator) }
            })
          )
      }
    }
  }
}
