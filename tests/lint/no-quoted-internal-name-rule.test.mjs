import { describe, expect, it } from "@jest/globals"

import { noQuotedInternalNameRule } from "../../scripts/lint/no-quoted-internal-name-rule.mjs"
import { messageIdsOf as ruleMessageIdsOf } from "../helpers/lint/rule-linter.mjs"

/** The message ids the rule reports for `code`, in source order. */
function messageIdsOf(code) {
  return ruleMessageIdsOf(noQuotedInternalNameRule, code)
}

describe("noQuotedInternalNameRule", () => {
  it("accepts snake_case members valued by their names, identifier keys and reads", () => {
    expect(
      messageIdsOf(`
enum EventType { USER_MESSAGE = "USER_MESSAGE", not_running = "not_running", PENDING = "PENDING", trace = "trace" }
const labels = { UserMessage: "User" }
export const label = labels[EventType.USER_MESSAGE]
`)
    ).toEqual([])
  })

  it("reports an enum member that is not snake_case and a value that is not its member's name", () => {
    expect(
      messageIdsOf(`
enum EventType { "user/message" = "user/message", UserMessage = "UserMessage", camelCase = "camelCase", TASK_EVENT = "task.event", task_event = "task.event" }
`)
    ).toEqual([
      "memberNotSnakeCase",
      "memberNotSnakeCase",
      "memberNotSnakeCase",
      "valueNotMember",
      "valueNotMember"
    ])
  })

  it("accepts a member in capitals, whose acronyms standard/acronym-case judges, and numeric values", () => {
    expect(
      messageIdsOf(`
enum Transport { URL = "URL", IPC = "IPC", HTTP_STREAM = "HTTP_STREAM" }
enum Level { trace = 0, DEBUG = 1 }
`)
    ).toEqual([])
  })

  it("reports a quoted key and a member read through a quoted key", () => {
    expect(
      messageIdsOf(`
interface Handlers { "settings.changed": () => void }
const handlers: Handlers = { "settings.changed": () => {} }
handlers["settings.changed"]()
`)
    ).toEqual(["quotedKey", "quotedKey", "quotedAccess"])
  })

  it("accepts values marked external, and reads of an external enum", () => {
    expect(
      messageIdsOf(`
// external-value: HTTP header names (RFC 9110)
enum HTTPHeader { "content-type" = "content-type" }
const headers = {
  // external-value: HTTP header names (RFC 9110)
  "content-type": "text/plain"
}
export const header = HTTPHeader["content-type"]
`)
    ).toEqual([])
  })

  it("reports an enum of file names, whose values cannot be their members' names", () => {
    expect(
      messageIdsOf(`
enum ConfigFile { CONFIG_YAML = "config.yaml", "secrets.env" = "secrets.env" }
`)
    ).toEqual(["valueNotMember", "memberNotSnakeCase"])
  })

  it("reports an external marker without a reason", () => {
    expect(
      messageIdsOf(`
// external-value
enum HTTPHeader { "content-type" = "content-type" }
`)
    ).toEqual(["markerWithoutReason"])
  })
})
