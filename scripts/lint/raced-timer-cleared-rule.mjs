/**
 * ESLint rule `standard/raced-timer-cleared` (STYLE.md "Timer & Handle
 * Hygiene": every `setTimeout` armed inside a `Promise.race` is cleared when
 * the race settles). A function that calls `Promise.race` and arms a timer
 * with `setTimeout` calls `clearTimeout` in a `finally`: the `finally` block
 * of a `try`, or the callback of `.finally(…)`.
 *
 * A timer armed by a function the racing one calls is not seen here; neither
 * are `.unref()` on long-lived timers and the closing of sockets and child
 * processes, which stay a per-file read.
 */

/** The functions a race and its timer are looked for in. */
const FunctionTypes = [
    "FunctionDeclaration",
    "FunctionExpression",
    "ArrowFunctionExpression"
  ],
  /** The global function that arms a timer. */
  ArmTimerName = "setTimeout",
  /** The global function that clears a timer. */
  ClearTimerName = "clearTimeout",
  /** The promise method that runs once a promise settles. */
  FinallyMethodName = "finally",
  /** The calls of `Promise.race`, as an ESLint selector. */
  PromiseRaceSelector =
    "CallExpression[callee.object.name='Promise'][callee.property.name='race']"

/** True when `node` is a call of the global function `name`. */
function isCallOf(node, name) {
  return (
    node.type === "CallExpression" &&
    node.callee.type === "Identifier" &&
    node.callee.name === name
  )
}

/** True when `node` is where a settled race is cleaned up: `finally {…}` or `.finally(…)`. */
function isFinally(node) {
  return (
    (node.type === "BlockStatement" &&
      node.parent.type === "TryStatement" &&
      node.parent.finalizer === node) ||
    (node.type === "CallExpression" &&
      node.callee.type === "MemberExpression" &&
      node.callee.property.name === FinallyMethodName)
  )
}

/** The rule `standard/raced-timer-cleared`, as `eslint.config.mjs` registers it. */
export const racedTimerClearedRule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "A timer armed beside a Promise.race is cleared in a finally."
    },
    messages: {
      timerNotCleared:
        "This function arms a `setTimeout` and races it with `Promise.race`, but no `finally` clears it. Clear the timer when the race settles: `await Promise.race([…]).finally(() => clearTimeout(timer))`, or `try { … } finally { clearTimeout(timer) }` (STYLE.md 'Timer & Handle Hygiene')."
    },
    schema: []
  },
  create(context) {
    const { sourceCode } = context

    /** The nodes below `node`, itself included. */
    function descendants(node) {
      return [
        node,
        ...(sourceCode.visitorKeys[node.type] ?? [])
          .flatMap(key => node[key] ?? [])
          .filter(child => typeof child?.type === "string")
          .flatMap(descendants)
      ]
    }

    return {
      [PromiseRaceSelector](node) {
        const scope =
            sourceCode
              .getAncestors(node)
              .findLast(({ type }) => FunctionTypes.includes(type)) ??
            sourceCode.ast,
          nodes = descendants(scope)

        if (
          nodes.some(candidate => isCallOf(candidate, ArmTimerName)) &&
          !nodes
            .filter(isFinally)
            .flatMap(descendants)
            .some(candidate => isCallOf(candidate, ClearTimerName))
        ) {
          context.report({ node, messageId: "timerNotCleared" })
        }
      }
    }
  }
}
