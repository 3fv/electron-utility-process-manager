/**
 * ESLint rule `standard/no-duplicate-code`
 * (`STYLE.md 'Duplicated code'`): duplicated code is extracted.
 * Reports a block of the linted file when the workspace holds
 *
 * - 2 or more occurrences of it and it has 8 or more code lines, or
 * - 3 or more occurrences of it and it has 5 or more code lines.
 *
 * Code lines are nonblank, non-comment lines that are not part of a
 * declaration no function can replace: an import or export statement, a type
 * alias, an interface or an enum.
 *
 * Two blocks are the same block when their tokens match, where
 *
 * - identifiers match under consistent renaming: every name of one block
 *   stands for one name of the other;
 * - a literal (string, number, template text, regular expression, JSX text)
 *   in executable code matches any other literal: it is a value a parameter
 *   of the extracted function carries. Executable code is the parameters and
 *   body of a function, method, accessor, constructor, class static block or
 *   arrow function, and a module- or namespace-level statement that is not a
 *   variable statement (a call, control flow);
 * - a literal in data must be equal in both blocks, since otherwise every
 *   table of one shape would be a copy of every other. Data is: an object or
 *   array literal with everything nested in it short of a function with a
 *   block body, also when it is an argument inside a function (so a schema
 *   builder chain and a table of `key => text(key)` entries are data); a
 *   module- or namespace-level variable statement that is not a function; a
 *   class field initializer; a type; an import, export or enum; and a string
 *   passed to a call that also takes a function, which names that function
 *   (the title of a test or suite, the event of a listener) and is its
 *   identity rather than a parameter.
 *
 * A block that must stay duplicated is wrapped in the comments
 * `// jscpd:ignore-start: <reason>` and `// jscpd:ignore-end`; the start
 * comment states why, and one without a reason is reported.
 *
 * Detection (`duplicate-code-detector.mjs`) runs `jscpd` twice, once per
 * ESLint process, over the whole workspace, so a file is checked against all
 * the others whichever files are being linted. The first run compares
 * literals and yields the blocks that are equal up to names. The second
 * ignores literals; each of its clone pairs is cut at every line where a data
 * literal differs between the two occurrences, and a part is kept when a
 * literal of executable code differs in it.
 *
 * The token floor. The rule text counts lines only; `jscpd` also needs a
 * fewest number of tokens, 40 here, and a kept part of the second run needs as
 * many. Measured over the workspace with literals compared, when the floor of
 * 40 reported nothing: a floor of 39 added 7 blocks, 38 14, 37 20, 36 32, 35
 * 51, 30 123, 25 194, 20 283 and 15 312; below that `jscpd` merges unrelated
 * runs and the count falls again (10: 212, 5: 59, 1: 6), so a check on code
 * lines alone is not available. Of 24 blocks read at 35 and 7 at 39, more
 * than half were not code a function can replace: runs that end one function
 * and begin the next (closing brackets, a doc comment, a signature), class
 * fields with a constructor's parameter list, `this.x = x` assignment lists,
 * and rows of a table or schema; the rest were real but short repeats. Every
 * floor below 40 adds blocks of the first kind, so 40 is the lowest floor
 * that adds none; the short real repeats it leaves out remain a review item.
 */

import Path from "node:path"
import { isDefined } from "./predicates.mjs"

import { detectDuplicateBlocks } from "./duplicate-code-detector.mjs"
import {
  describeLocation,
  hasIgnoreReason,
  RootPath,
  ScanSubpaths
} from "./lint-source-files.mjs"

/** Where `jscpd` writes its two reports. */
const ReportPath = Path.join(RootPath, "build", "duplicate-code"),
  /** The comment that keeps a block out of detection; its reason follows. */
  IgnoreStartPattern = /jscpd:ignore-start(.*)$/m

/**
 * The rule over the TypeScript and JavaScript sources under `scanSubpaths` of `rootDir`; the
 * blocks are detected on the first file linted and kept for the process.
 * Without arguments it reads the workspace.
 */
export function createNoDuplicateCodeRule({
  rootDir = RootPath,
  scanSubpaths = ScanSubpaths,
  reportPath = ReportPath
} = {}) {
  /** The duplicated blocks by file, detected on first use. */
  let blocksByFile = null

  /** The duplicated blocks by file, detected on the first call. */
  function readBlocksByFile() {
    blocksByFile ??= detectDuplicateBlocks({
      rootDir,
      scanSubpaths,
      reportPath,
      workspacePath: RootPath
    })
    return blocksByFile
  }

  return {
    meta: {
      type: "problem",
      docs: {
        description: "Duplicated code is extracted into one shared function."
      },
      messages: {
        duplicated:
          "These {{codeLineCount}} code lines occur {{count}} times: also at {{others}}. Extract one shared function and call it from each place.",
        ignoreWithoutReason:
          "`jscpd:ignore-start` must state why: `// jscpd:ignore-start: <reason>`."
      },
      schema: []
    },
    create(context) {
      const { sourceCode, filename } = context

      return {
        Program() {
          sourceCode
            .getAllComments()
            .map(comment => ({
              comment,
              ignore: IgnoreStartPattern.exec(comment.value)
            }))
            .filter(
              ({ ignore }) => isDefined(ignore) && !hasIgnoreReason(ignore[1])
            )
            .forEach(({ comment }) =>
              context.report({
                loc: comment.loc,
                messageId: "ignoreWithoutReason"
              })
            )
          ;(readBlocksByFile().get(filename) ?? []).forEach(
            ({ occurrences, codeLineCount, occurrence }) =>
              context.report({
                loc: {
                  start: { line: occurrence.start, column: 0 },
                  end: { line: occurrence.end, column: 0 }
                },
                messageId: "duplicated",
                data: {
                  codeLineCount: String(codeLineCount),
                  count: String(occurrences.length),
                  others: occurrences
                    .filter(other => other !== occurrence)
                    .map(({ name, start }) => describeLocation(name, start))
                    .join(", ")
                }
              })
          )
        }
      }
    }
  }
}

/** The rule over the workspace, as `eslint.config.mjs` registers it. */
export const noDuplicateCodeRule = createNoDuplicateCodeRule()
