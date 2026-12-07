/**
 * Exception comments of the workspace's ESLint rules. A site that cannot
 * follow a rule carries `// <marker>: <reason>` directly above it: above the
 * statement, member or declaration that holds it. The reason is mandatory and
 * says why this site cannot follow the rule; a marker without one is reported.
 * There is no allow-list file and no baseline.
 */

import { isDefined } from "./predicates.mjs"

import { hasIgnoreReason } from "./lint-source-files.mjs"

/** What a regular expression treats as an operator, to be escaped in a marker. */
const RegExpOperatorPattern = /[.*+?^${}()|[\]\\]/g,
  /** The message id of a marker without a reason. */
  ExceptionWithoutReasonMessageId = "exceptionWithoutReason"

/** The messages a rule with exception comments adds to its own. */
export const ExceptionMessages = {
  [ExceptionWithoutReasonMessageId]:
    "`{{marker}}` must state why this site cannot follow the rule: `// {{marker}}: <reason>`."
}

/**
 * The `meta` of a problem rule with exception comments: its `description`,
 * its own `messages` followed by those of its exception comments, and no
 * options.
 */
export function exceptionRuleMeta(description, messages) {
  return {
    type: "problem",
    docs: { description },
    messages: { ...messages, ...ExceptionMessages },
    schema: []
  }
}

/** Matches `marker` at the start of a comment line; its reason follows. */
function markerPattern(marker) {
  return new RegExp(
    `^[\\s*]*${marker.replace(RegExpOperatorPattern, "\\$&")}(?![\\w-])(.*)$`,
    "m"
  )
}

/**
 * Reads the `marker` exception comments of the file `context` lints.
 * `covers(node)` is true when `node`, or a statement, member or declaration
 * around it, has the marker directly above it; `coversFile()` is true when any
 * comment of the file has it (for findings about the file itself). Both report
 * a marker that gives no reason, once.
 */
export function createExceptionReader(context, marker) {
  const { sourceCode } = context,
    pattern = markerPattern(marker),
    reported = new Set()

  /** True when one of `comments` is the marker; reports it when it has no reason. */
  function isMarked(comments) {
    return comments.some(comment => {
      const match = pattern.exec(comment.value)

      if (
        isDefined(match) &&
        !hasIgnoreReason(match[1]) &&
        !reported.has(comment)
      ) {
        reported.add(comment)
        context.report({
          loc: comment.loc,
          messageId: ExceptionWithoutReasonMessageId,
          data: { marker }
        })
      }
      return isDefined(match)
    })
  }

  return {
    covers(node) {
      return sourceCode
        .getAncestors(node)
        .concat(node)
        .some(ancestor => isMarked(sourceCode.getCommentsBefore(ancestor)))
    },
    coversFile() {
      return isMarked(sourceCode.getAllComments())
    }
  }
}

/** The comment that marks a name or a value defined outside this workspace; its reason follows. */
const ExternalValuePattern = /external-value(.*)$/m,
  /** The message id of a marker of an external value that gives no reason. */
  ExternalValueWithoutReasonMessageId = "markerWithoutReason"

/** The messages a rule that reads the markers of external values adds to its own. */
export const ExternalValueMessages = {
  [ExternalValueWithoutReasonMessageId]:
    "`external-value` must give a reason: `// external-value: <reason>`."
}

/** The node whose leading comments belong to `node`: its export wrapper when it has one. */
export function commentHost(node) {
  return node.parent?.type.startsWith("Export") ? node.parent : node
}

/**
 * Reads the `// external-value: <reason>` markers of the file `context` lints:
 * a name or a value another system defines keeps its spelling, and its
 * declaration says so directly above the declaration, or above the statement,
 * interface, enum, class member or object-literal property that holds it.
 * Every rule that exempts external names reads the marker here, so it means
 * the same thing in each of them.
 *
 * - `markerOf(node)`: the marker directly above `node` (or its export), or null;
 * - `isExternal(node)`: true when `node` or one of its ancestors carries it;
 * - `checkMarker(node)`: reports a marker above `node` without a reason, once;
 * - `covers(node)`: `isExternal`, also reporting each such marker without a
 *   reason.
 */
export function createExternalValueReader(context) {
  const { sourceCode } = context,
    reported = new Set()

  /** The marker comment directly before `node`, or null. */
  function markerOf(node) {
    return ExternalValuePattern.exec(
      sourceCode
        .getCommentsBefore(commentHost(node))
        .map(({ value }) => value)
        .join("\n")
    )
  }

  /** `node` and its ancestors, innermost first. */
  function withAncestors(node) {
    return [node, ...sourceCode.getAncestors(node).reverse()]
  }

  /** Reports a marker above `node` that gives no reason, once per node. */
  function checkMarker(node) {
    const marker = markerOf(node)

    if (
      isDefined(marker) &&
      !hasIgnoreReason(marker[1]) &&
      !reported.has(commentHost(node))
    ) {
      reported.add(commentHost(node))
      context.report({ node, messageId: ExternalValueWithoutReasonMessageId })
    }
  }

  return {
    markerOf,
    checkMarker,
    isExternal(node) {
      return withAncestors(node).some(each => isDefined(markerOf(each)))
    },
    covers(node) {
      const marked = withAncestors(node).filter(each =>
        isDefined(markerOf(each))
      )

      marked.forEach(checkMarker)
      return marked.length > 0
    }
  }
}
