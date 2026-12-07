/**
 * ESLint rule `standard/no-unexplained-syntax`: syntax STYLE.md rules out
 * unless the site states why it cannot follow the rule. It is ESLint's
 * `no-restricted-syntax` with an exception comment: each option is
 * `{ selector, message, marker }`, and a node the selector matches is reported
 * with `message` unless `// <marker>: <reason>` stands directly above it (above
 * its statement, member or declaration). The reason is mandatory.
 *
 * A marker may be one other rules read as well: the bans on names ending in
 * `Dir` or `FileName` take `external-value`, the marker of a name another
 * system (a tool's option, jest's `rootDir`) defines.
 *
 * `eslint.config.mjs` lists the options, each with its STYLE.md section. A
 * class of syntax that has no exception at all is a `no-restricted-syntax`
 * entry there instead.
 */

import {
  createExceptionReader,
  ExceptionMessages
} from "./lint-exception-comments.mjs"

/** The rule `standard/no-unexplained-syntax`, as `eslint.config.mjs` registers it. */
export const noUnexplainedSyntaxRule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Syntax STYLE.md rules out needs an exception comment with a reason."
    },
    messages: {
      unexplained:
        "{{message}} A site that cannot follow the rule says why: `// {{marker}}: <reason>` directly above it.",
      ...ExceptionMessages
    },
    schema: {
      type: "array",
      items: {
        type: "object",
        properties: {
          selector: { type: "string" },
          message: { type: "string" },
          marker: { type: "string" }
        },
        required: ["selector", "message", "marker"],
        additionalProperties: false
      }
    }
  },
  create(context) {
    return Object.fromEntries(
      context.options.map(({ selector, message, marker }) => {
        const exception = createExceptionReader(context, marker)

        return [
          selector,
          node => {
            if (!exception.covers(node)) {
              context.report({
                node,
                messageId: "unexplained",
                data: { message, marker }
              })
            }
          }
        ]
      })
    )
  }
}
