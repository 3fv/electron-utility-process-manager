/**
 * ESLint rule `standard/no-enum-name-in-member`
 * (`STYLE.md 'Enums'`): an enum member never
 * repeats a word of its enum's name. A member is read with its enum
 * (`PlaybackStopReason.Sleep`), so a word of the enum's name in the member says
 * it twice (`PlaybackClearReason.Playback`); an enum whose only member would
 * be such a word is no enumeration and is not declared.
 *
 * Reported: an enum member whose name holds a PascalCase word of its enum's
 * name, unless the enum is marked `// external-value: <reason>` (a value another system spells), or
 * carries `// enum-member-name: <reason>` directly above the enum or the
 * member. A marker without a reason is reported.
 *
 * A name splits into its words as `wordsOf` of `acronym-words.mjs` splits it,
 * so an acronym is one word (`UIState` is `UI`, `State`), as in every rule.
 */

import { isDefined } from "./predicates.mjs"

import { wordsOf } from "./acronym-words.mjs"
import {
  createExceptionReader,
  createExternalValueReader,
  ExceptionMessages
} from "./lint-exception-comments.mjs"

/** The exception marker of the rule. */
const Marker = "enum-member-name"

/** The rule `standard/no-enum-name-in-member`, as `eslint.config.mjs` registers it. */
export const noEnumNameInMemberRule = {
  meta: {
    type: "problem",
    docs: {
      description: "An enum member does not repeat a word of its enum's name."
    },
    messages: {
      memberRepeatsEnumWord:
        "Enum member `{{member}}` repeats `{{word}}` of its enum's name `{{name}}`. A member names its value without its enum's words (`PlaybackStopReason.Sleep`); an enum that would hold only such a member, or that is no enumeration (file modes), is not declared; a member that must keep the word is marked `// enum-member-name: <reason>`.",
      ...ExceptionMessages
    },
    schema: []
  },
  create(context) {
    const exceptions = createExceptionReader(context, Marker),
      { markerOf } = createExternalValueReader(context)

    return {
      TSEnumDeclaration(node) {
        const name = node.id.name

        if (isDefined(markerOf(node))) {
          return
        }

        const enumWords = new Set(wordsOf(name)),
          members = node.body?.members ?? node.members

        members
          .filter(member => member.id.type === "Identifier")
          .forEach(member => {
            const word = wordsOf(member.id.name).find(part =>
              enumWords.has(part)
            )

            if (isDefined(word) && !exceptions.covers(member)) {
              context.report({
                node: member.id,
                messageId: "memberRepeatsEnumWord",
                data: { member: member.id.name, word, name }
              })
            }
          })
      }
    }
  }
}
