/**
 * ESLint rule `standard/factory-model` (STYLE.md "Factory Model"). A class
 * with a static `create()` factory
 *
 * - has a `private` (or `protected`) constructor, so every instance comes
 *   through `create()`;
 * - does more in `create()` than forward its parameters to `new`: a factory
 *   that only forwards is removed and the class is constructed with `new`.
 *
 * A factory that must stay as it is carries `// factory: <reason>` directly
 * above `create`. Whether construction is genuinely async or validates, the
 * criterion for having a factory at all, is not decided here.
 */

import { isNil } from "./predicates.mjs"

import {
  createExceptionReader,
  ExceptionMessages
} from "./lint-exception-comments.mjs"

/** The name of the static factory. */
const FactoryName = "create",
  /** The comment that keeps a factory as it is; its reason follows. */
  FactoryMarker = "factory",
  /** The constructor accessibilities that force callers through the factory. */
  ClosedAccessibilities = ["private", "protected"]

/** The name an argument forwards: `name` or `...name`; null for anything else. */
function forwardedName(argument) {
  const value = argument.type === "SpreadElement" ? argument.argument : argument

  return value.type === "Identifier" ? value.name : null
}

/** The name a parameter binds: `name`, `name = default` or `...name`. */
function parameterName(parameter) {
  const binding =
    parameter.type === "AssignmentPattern"
      ? parameter.left
      : parameter.type === "RestElement"
        ? parameter.argument
        : parameter

  return binding.type === "Identifier" ? binding.name : null
}

/** True when the factory's body is `return new <className>(<its parameters>)`. */
function onlyForwards({ value }, className) {
  const [statement, ...others] = value.body?.body ?? [],
    created = statement?.type === "ReturnStatement" ? statement.argument : null,
    parameters = value.params.map(parameterName)

  return (
    others.length === 0 &&
    !value.async &&
    created?.type === "NewExpression" &&
    created.callee.type === "Identifier" &&
    created.callee.name === className &&
    created.arguments.every(argument =>
      parameters.includes(forwardedName(argument))
    )
  )
}

/** The rule `standard/factory-model`, as `eslint.config.mjs` registers it. */
export const factoryModelRule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "A static create() factory has a private constructor and does more than forward to new."
    },
    messages: {
      openConstructor:
        "`{{name}}` has a static `create()` and a constructor callers can reach. Declare `private constructor(…)` so every instance comes through `create()` (STYLE.md 'Factory Model'), or say why not: `// factory: <reason>`.",
      forwardingFactory:
        "`{{name}}.create()` only forwards its parameters to `new {{name}}(…)`. Remove it and construct the class with `new` (STYLE.md 'Factory Model'), or say why it stays: `// factory: <reason>`.",
      ...ExceptionMessages
    },
    schema: []
  },
  create(context) {
    const exception = createExceptionReader(context, FactoryMarker)

    return {
      ClassBody(node) {
        const methods = node.body.filter(
            ({ type }) => type === "MethodDefinition"
          ),
          factory = methods.find(
            ({ key, static: isStatic, computed }) =>
              isStatic && !computed && key.name === FactoryName
          ),
          constructor = methods.find(({ kind }) => kind === "constructor"),
          name = node.parent.id?.name ?? "The class"

        if (isNil(factory) || exception.covers(factory)) {
          return
        }
        if (!ClosedAccessibilities.includes(constructor?.accessibility)) {
          context.report({
            node: factory.key,
            messageId: "openConstructor",
            data: { name }
          })
        }
        if (onlyForwards(factory, name)) {
          context.report({
            node: factory.key,
            messageId: "forwardingFactory",
            data: { name }
          })
        }
      }
    }
  }
}
