/**
 * ESLint rule `standard/no-own-type-refinement`
 * (`STYLE.md 'Types build on types'`): a type builds on other types; it
 * is not cut out of a larger one. A refinement is `Omit`, `Pick`, `Exclude`
 * or `Extract` (the TypeScript utilities, not a name the file declares), or
 * a type that does the same by hand:
 *
 * - a mapped type whose `as` clause drops keys (`[K in keyof T as … ? never
 *   : K]`);
 * - a mapped type indexed by its own keys that keeps some of them
 *   (`{ [K in Keys]: … ? K : never }[Keys]`);
 * - a conditional type that keeps or drops its checked type
 *   (`T extends U ? T : never`, `T extends U ? never : T`);
 * - a zod schema's `.pick(mask)` or `.omit(mask)`, which cut keys out of the
 *   schema and of the type it infers.
 *
 * The rule reports
 *
 * - a nested refinement: one whose refined type is itself a refinement,
 *   directly or through a type alias the file declares (for a schema: a
 *   `.pick()` or `.omit()` of one, or of a constant the file makes with one);
 * - a refinement of a type this workspace declares: a type, interface,
 *   class, enum or type parameter of the file, an import from a relative path
 *   (this package's own modules), `typeof` such a value, and what `z.infer`,
 *   `z.input`, `z.output`, `ReturnType`, `Parameters`, `InstanceType`,
 *   `ConstructorParameters`, `Awaited`, `NonNullable`, `Partial`, `Required`
 *   or `Readonly` make of such a type, which is the same type.
 *
 * A refined type that comes from another package or from a library global
 * (`Window`, `KeyboardEventInit`) passes, once. A rare edge case that cannot
 * be built up says why: `// type-refinement: <reason>` directly above its
 * statement, member or declaration.
 */

import { isDefined, isNil } from "./predicates.mjs"
import { match } from "ts-pattern"

import {
  createExceptionReader,
  exceptionRuleMeta
} from "./lint-exception-comments.mjs"

/** The TypeScript utilities that refine a type; each is a library global. */
const RefinementUtilities = new Set(["Omit", "Pick", "Exclude", "Extract"]),
  /** The library globals that make a type of their type argument's own members. */
  TransparentUtilities = new Set([
    "ReturnType",
    "Parameters",
    "ConstructorParameters",
    "InstanceType",
    "Awaited",
    "NonNullable",
    "Partial",
    "Required",
    "Readonly"
  ]),
  /** The members of zod's namespace that make the type of a schema. */
  ZodTypeMembers = new Set(["infer", "input", "output", "TypeOf"]),
  /** zod's module specifiers. */
  ZodSourcePattern = /^zod(\/|$)/,
  /** The module specifiers of this package's own modules: a relative path. */
  WorkspaceSourcePattern = /^\./,
  /** The methods of a zod object schema that cut keys out of it. */
  SchemaRefinementMethods = new Set(["pick", "omit"]),
  /** The comment that keeps a refinement; its reason follows. */
  TypeRefinementMarker = "type-refinement",
  /** Runs of whitespace, folded into one space in a message. */
  WhitespacePattern = /\s+/g,
  /** The most characters of a refinement a message quotes. */
  RefinementTextMaxLength = 80

/** The variable `name` resolves to from `scope`, or null. */
function findVariable(scope, name) {
  for (let current = scope; isDefined(current); current = current.upper) {
    const variable = current.set.get(name)

    if (isDefined(variable)) return variable
  }
  return null
}

/** True when `variable` is declared nowhere in the source: a library global. */
function isGlobal(variable) {
  return isNil(variable) || variable.defs.length === 0
}

/** True when `variable` is declared by this workspace. */
function isWorkspaceVariable(variable) {
  if (isGlobal(variable)) return false

  const [def] = variable.defs

  return def.type === "ImportBinding"
    ? WorkspaceSourcePattern.test(def.parent.source.value)
    : true
}

/** The leftmost identifier of an entity name or member chain (`A` of `A.B.C`). */
function rootIdentifier(name) {
  return name.type === "TSQualifiedName"
    ? rootIdentifier(name.left)
    : name.type === "MemberExpression"
      ? rootIdentifier(name.object)
      : name
}

/**
 * The name a type reference names: a `TSTypeReference`'s type name, or the
 * expression of an `extends` or `implements` clause (`TSInterfaceHeritage`,
 * `TSClassImplements`), which name a type the same way.
 */
function referencedName(node) {
  return node.typeName ?? node.expression
}

/** The node types that name a type and take type arguments. */
const ReferenceTypes = new Set([
  "TSTypeReference",
  "TSInterfaceHeritage",
  "TSClassImplements"
])

/** The rule `standard/no-own-type-refinement`, as `eslint.config.mjs` registers it. */
export const noOwnTypeRefinementRule = {
  meta: exceptionRuleMeta(
    "A type builds on other types: no nested refinement, and no refinement of a type the workspace declares.",
    {
      nestedRefinement:
        "`{{refinement}}` refines a type that is already refined. Declare the smaller type as a base and build the larger one on it (STYLE.md 'Types build on types'); a rare edge case says why: `// type-refinement: <reason>`.",
      workspaceRefinement:
        "`{{refinement}}` refines `{{name}}`, a type this workspace declares. Build up instead: the smaller type is the base, the larger one extends it (for a zod schema: a base schema and `.extend()` or its `.shape`) (STYLE.md 'Types build on types'); a rare edge case says why: `// type-refinement: <reason>`."
    }
  ),
  create(context) {
    const { sourceCode } = context,
      exception = createExceptionReader(context, TypeRefinementMarker)

    /** The variable the identifier `node` names, from its own scope. */
    function variableOf(node) {
      return findVariable(sourceCode.getScope(node), node.name)
    }

    /** True when `node` is a reference to a refinement utility. */
    function isRefinementReference(node) {
      if (!ReferenceTypes.has(node.type)) return false

      const name = referencedName(node)

      return (
        name.type === "Identifier" &&
        RefinementUtilities.has(name.name) &&
        isGlobal(variableOf(name))
      )
    }

    /** True when `node` is the mapped type parameter `key` (by name). */
    function isKeyReference(node, key) {
      return (
        node.type === "TSTypeReference" &&
        node.typeName.type === "Identifier" &&
        node.typeName.name === key.name
      )
    }

    /** True when one branch of the conditional `node` is `never` and the other `kept`. */
    function keepsOrDrops(node, kept) {
      return (
        node.type === "TSConditionalType" &&
        ((node.falseType.type === "TSNeverKeyword" && kept(node.trueType)) ||
          (node.trueType.type === "TSNeverKeyword" && kept(node.falseType)))
      )
    }

    /** The key and constraint of a mapped type, in either AST form. */
    function mappedKey(node) {
      return {
        key: node.key ?? node.typeParameter.name,
        constraint: node.constraint ?? node.typeParameter.constraint
      }
    }

    /**
     * The type a hand-written refinement refines, or null when `node` is
     * none: the constraint of a key-dropping mapped type, or the checked type
     * of a filtering conditional type.
     */
    function handWrittenRefined(node) {
      if (node.type === "TSMappedType") {
        const { key, constraint } = mappedKey(node)

        return isDefined(node.nameType) &&
          keepsOrDrops(node.nameType, type => isKeyReference(type, key))
          ? constraint
          : null
      }
      if (
        node.type === "TSIndexedAccessType" &&
        node.objectType.type === "TSMappedType"
      ) {
        const mapped = node.objectType,
          { key, constraint } = mappedKey(mapped)

        return isDefined(mapped.typeAnnotation) &&
          keepsOrDrops(mapped.typeAnnotation, type =>
            isKeyReference(type, key)
          ) &&
          sourceCode.getText(node.indexType) === sourceCode.getText(constraint)
          ? constraint
          : null
      }
      if (
        node.type === "TSConditionalType" &&
        !(node.parent.type === "TSMappedType" && node.parent.nameType === node)
      ) {
        const checked = sourceCode.getText(node.checkType)

        return keepsOrDrops(node, type => sourceCode.getText(type) === checked)
          ? node.checkType
          : null
      }
      return null
    }

    /** The type `node` refines, or null when it is no refinement. */
    function refinedTypeOf(node) {
      return isRefinementReference(node)
        ? (node.typeArguments?.params[0] ?? null)
        : handWrittenRefined(node)
    }

    /** True when `node` is a refinement, directly or through a type alias of the file. */
    function isRefinement(node) {
      if (isDefined(refinedTypeOf(node))) return true
      if (
        node.type !== "TSTypeReference" ||
        node.typeName.type !== "Identifier"
      ) {
        return false
      }

      const variable = variableOf(node.typeName),
        alias = variable?.defs.find(
          ({ node: declaration }) =>
            declaration.type === "TSTypeAliasDeclaration"
        )?.node

      return isDefined(alias) && isDefined(refinedTypeOf(alias.typeAnnotation))
    }

    /** The zod schema type a `z.infer`-like reference reads, or null. */
    function zodSchemaType(node) {
      const { typeName } = node

      if (
        typeName.type !== "TSQualifiedName" ||
        typeName.left.type !== "Identifier" ||
        !ZodTypeMembers.has(typeName.right.name)
      ) {
        return null
      }

      const [def] = variableOf(typeName.left)?.defs ?? []

      return def?.type === "ImportBinding" &&
        ZodSourcePattern.test(def.parent.source.value)
        ? (node.typeArguments?.params[0] ?? null)
        : null
    }

    /**
     * The name of the first workspace declaration `type` is made of, or null
     * when it comes from a library.
     */
    function workspaceNameOf(type) {
      if (!isDefined(type)) return null

      return match(type.type)
        .with("TSTypeReference", () => {
          const schema = zodSchemaType(type)

          if (isDefined(schema)) return workspaceNameOf(schema)

          const root = rootIdentifier(type.typeName),
            variable = variableOf(root)

          if (TransparentUtilities.has(root.name) && isGlobal(variable)) {
            return workspaceNameOf(type.typeArguments?.params[0])
          }
          return isWorkspaceVariable(variable) ? root.name : null
        })
        .with("TSTypeQuery", () => {
          if (type.exprName.type === "TSImportType") return null

          const root = rootIdentifier(type.exprName)

          return isWorkspaceVariable(variableOf(root))
            ? `typeof ${root.name}`
            : null
        })
        .with("TSTypeOperator", () => workspaceNameOf(type.typeAnnotation))
        .with("TSIndexedAccessType", () => workspaceNameOf(type.objectType))
        .with("TSArrayType", () => workspaceNameOf(type.elementType))
        .with(
          "TSUnionType",
          "TSIntersectionType",
          () => type.types.map(workspaceNameOf).find(isDefined) ?? null
        )
        .with("TSTypeLiteral", "TSMappedType", () => sourceCode.getText(type))
        .otherwise(() => null)
    }

    /**
     * Reports the refinement `node`: as nested when `isNested()`, otherwise as
     * a refinement of the workspace declaration `workspaceName()` names, when
     * it names one.
     */
    function reportRefinement(node, isNested, workspaceName) {
      const refinement = sourceCode
        .getText(node)
        .replace(WhitespacePattern, " ")
        .slice(0, RefinementTextMaxLength)

      if (isNested()) {
        context.report({
          node,
          messageId: "nestedRefinement",
          data: { refinement }
        })
        return
      }

      const name = workspaceName()

      if (isDefined(name)) {
        context.report({
          node,
          messageId: "workspaceRefinement",
          data: { refinement, name }
        })
      }
    }

    /** Reports `node` when it is a refinement the rule forbids. */
    function check(node) {
      const refined = refinedTypeOf(node)

      if (!isDefined(refined) || exception.covers(node)) return

      reportRefinement(
        node,
        () => isRefinement(refined),
        () => workspaceNameOf(refined)
      )
    }

    /** True when `node` is a schema's `.pick(mask)` or `.omit(mask)`. */
    function isSchemaRefinement(node) {
      return (
        node.type === "CallExpression" &&
        node.callee.type === "MemberExpression" &&
        !node.callee.computed &&
        node.callee.property.type === "Identifier" &&
        SchemaRefinementMethods.has(node.callee.property.name) &&
        node.arguments.length === 1
      )
    }

    /** True when `schema` is refined: a refinement, or a constant of the file made by one. */
    function isRefinedSchema(schema) {
      if (isSchemaRefinement(schema)) return true
      if (schema.type !== "Identifier") return false

      const declarator = variableOf(schema)?.defs.find(
        ({ type }) => type === "Variable"
      )?.node

      return isDefined(declarator?.init) && isSchemaRefinement(declarator.init)
    }

    /** The identifier a value expression starts from (`A` of `A.b.c(…).d`), or null. */
    function valueRoot(expression) {
      if (expression.type === "Identifier") return expression
      if (expression.type === "MemberExpression") {
        return valueRoot(expression.object)
      }
      if (expression.type === "CallExpression") {
        return valueRoot(expression.callee)
      }
      return null
    }

    /** Reports a schema's `.pick()` or `.omit()` when the rule forbids it. */
    function checkSchema(node) {
      if (!isSchemaRefinement(node) || exception.covers(node)) return

      const schema = node.callee.object

      reportRefinement(
        node,
        () => isRefinedSchema(schema),
        () => {
          const root = valueRoot(schema)

          return isDefined(root) && isWorkspaceVariable(variableOf(root))
            ? root.name
            : null
        }
      )
    }

    return {
      CallExpression: checkSchema,
      TSTypeReference: check,
      TSInterfaceHeritage: check,
      TSClassImplements: check,
      TSMappedType: check,
      TSIndexedAccessType: check,
      TSConditionalType: check
    }
  }
}
