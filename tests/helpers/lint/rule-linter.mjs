import { Linter } from "eslint"
import tseslint from "typescript-eslint"

/** The rule's name in the linter configuration of the rule tests. */
const RuleId = "local/rule",
  /** The file a sample is linted as when the test names none. */
  DefaultFile = "sample.ts"

/**
 * The messages `rule` reports for `code`, in source order, linted in memory as
 * the file `filename` (relative to `cwd`, or absolute below it) with the
 * rule's `options`.
 */
export function lintWithRule(
  rule,
  code,
  { filename = DefaultFile, options = [], cwd = process.cwd() } = {}
) {
  return new Linter({ cwd }).verify(
    code,
    [
      {
        files: [
          "**/*.ts",
          "**/*.tsx",
          "**/*.mjs",
          "**/*.cjs",
          "**/*.js",
          "**/*.jsx"
        ],
        languageOptions: { parser: tseslint.parser },
        plugins: { local: { rules: { rule } } },
        rules: { [RuleId]: ["error", ...options] }
      }
    ],
    filename
  )
}

/** The message ids `rule` reports for `code`, in source order. */
export function messageIdsOf(rule, code, settings) {
  return lintWithRule(rule, code, settings).map(({ messageId }) => messageId)
}
