/**
 * ESLint rule `standard/no-if-else` (STYLE.md "Pattern Matching with
 * `ts-pattern`" and "General Conventions", OOP & FP over if/else):
 *
 * - an `if`/`else` that produces a value is a `match()` expression. It
 *   produces a value when every arm ends with `return <value>`, or when every
 *   arm assigns the same variable; the outermost `if` of a chain is reported,
 *   and no exception comment applies;
 * - any other `else` gives way to `match()`, an `Option` pipeline or an early
 *   return, unless `// else-branch: <reason>` stands directly above the `if`.
 *
 * `else if` itself is the `BanElseIf` entry of `no-restricted-syntax` in
 * `eslint.config.mjs`.
 */

import { isDefined, isNil } from "./predicates.mjs"

import {
  createExceptionReader,
  exceptionRuleMeta
} from "./lint-exception-comments.mjs"

/** The comment that keeps a plain `else`; its reason follows. */
const ElseBranchMarker = "else-branch"

/** True when `node` is the `else if` arm of another `if`. */
function isElseIf(node) {
  return node.parent.type === "IfStatement" && node.parent.alternate === node
}

/** The outermost `if` of the chain `node` belongs to. */
function chainRoot(node) {
  return isElseIf(node) ? chainRoot(node.parent) : node
}

/** The arms of the chain that starts at `node`; a missing final `else` is null. */
function chainArms(node) {
  return node.alternate?.type === "IfStatement"
    ? [node.consequent, ...chainArms(node.alternate)]
    : [node.consequent, node.alternate]
}

/** The statements of an arm: a block's body, or the one statement. */
function statementsOf(arm) {
  return arm.type === "BlockStatement" ? arm.body : [arm]
}

/** True when `arm` ends with `return <value>`. */
function returnsValue(arm) {
  const last = statementsOf(arm).at(-1)

  return last?.type === "ReturnStatement" && isDefined(last.argument)
}

/** The rule `standard/no-if-else`, as `eslint.config.mjs` registers it. */
export const noIfElseRule = {
  meta: exceptionRuleMeta(
    "A value-producing if/else is a match(); any other else needs a reason.",
    {
      valueIfElse:
        "This `if`/`else` produces a value ({{how}}). Write it as one expression: a conditional (`?:`), a lookup, or `match(…).with(…).otherwise(…)` where the package depends on ts-pattern (STYLE.md 'Pattern Matching with ts-pattern').",
      plainElse:
        "Replace this `else` with `match()`, an `Option` pipeline or an early return (STYLE.md 'General Conventions'). An `else` that must stay says why: `// else-branch: <reason>` directly above the `if`."
    }
  ),
  create(context) {
    const { sourceCode } = context,
      exception = createExceptionReader(context, ElseBranchMarker)

    /** The variables `arm` assigns with `=` in its own statements, as source text. */
    function assignedTargets(arm) {
      return statementsOf(arm)
        .filter(
          ({ type, expression }) =>
            type === "ExpressionStatement" &&
            expression.type === "AssignmentExpression" &&
            expression.operator === "="
        )
        .map(({ expression }) => sourceCode.getText(expression.left))
    }

    /** How the chain at `root` produces a value, or null when it does not. */
    function valueProduced(root) {
      const arms = chainArms(root)

      if (arms.includes(null)) {
        return null
      }
      if (arms.every(returnsValue)) {
        return "every arm returns one"
      }

      const [first, ...rest] = arms.map(assignedTargets),
        shared = first.find(target =>
          rest.every(targets => targets.includes(target))
        )

      return isNil(shared) ? null : `every arm assigns \`${shared}\``
    }

    return {
      IfStatement(node) {
        const root = chainRoot(node),
          how = valueProduced(root)

        if (isDefined(how)) {
          if (node === root) {
            context.report({ node, messageId: "valueIfElse", data: { how } })
          }
          return
        }
        if (
          isDefined(node.alternate) &&
          node.alternate.type !== "IfStatement" &&
          !exception.covers(node)
        ) {
          context.report({ node: node.alternate, messageId: "plainElse" })
        }
      }
    }
  }
}
