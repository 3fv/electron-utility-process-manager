import { describe, expect, it } from "@jest/globals"

import { noEnumNameInMemberRule } from "../../scripts/lint/no-enum-name-in-member-rule.mjs"
import { messageIdsOf as ruleMessageIdsOf } from "../helpers/lint/rule-linter.mjs"

/** The message ids the rule reports for `code`, in source order. */
function messageIdsOf(code) {
  return ruleMessageIdsOf(noEnumNameInMemberRule, code)
}

describe("noEnumNameInMemberRule", () => {
  it("accepts members that name their values without the enum's words", () => {
    expect(
      messageIdsOf(`
enum PlaybackStopReason { Sleep = "Sleep", Speech = "Speech" }
enum SettingsPanelDataSource { Plugin = "Plugin", Core = "Core" }
`)
    ).toEqual([])
  })

  it("reports a member that repeats a word of its enum's name", () => {
    expect(
      messageIdsOf(`
enum PlaybackClearReason { Playback = "Playback", Speech = "Speech" }
enum InvalidWakeWordReason { Invalid = "Invalid" }
`)
    ).toEqual(["memberRepeatsEnumWord", "memberRepeatsEnumWord"])
  })

  it("reads an acronym as one word, as acronym-words.mjs splits it", () => {
    expect(
      messageIdsOf(`
enum UIStateKind { Saved = "Saved", UIA = "UIA" }
enum HTTPAPIEvent { Session = "Session" }
enum IPCRole { IPC = "IPC" }
`)
    ).toEqual(["memberRepeatsEnumWord"])
  })

  it("exempts an enum of external values and a member marked with a reason", () => {
    expect(
      messageIdsOf(`
// external-value: DOMException names (WebIDL)
enum MediaErrorName { NotFoundError = "NotFoundError" }
// enum-member-name: the event name is relayed as a channel beside other channels
enum SettingsEvent { SettingsChanged = "SettingsChanged" }
enum WakeEvent {
  // enum-member-name: the member names the wake word, the phrase that woke the desktop
  WakeWord = "WakeWord"
}
`)
    ).toEqual([])
  })

  it("reports a marker without a reason", () => {
    expect(
      messageIdsOf(`
// enum-member-name
enum SettingsEvent { SettingsChanged = "SettingsChanged" }
`)
    ).toEqual(["exceptionWithoutReason"])
  })
})
