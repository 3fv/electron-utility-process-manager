import { describe, expect, it } from "@jest/globals"

import { acronymCaseRule } from "../../scripts/lint/acronym-case-rule.mjs"
import {
  acronymCasedName,
  NameWordKind,
  nameWords,
  wordsOf
} from "../../scripts/lint/acronym-words.mjs"
import { lintWithRule } from "../helpers/lint/rule-linter.mjs"

/** The findings the rule reports for `code`: `[messageId, name]` in source order. */
function findingsOf(code) {
  return lintWithRule(acronymCaseRule, code).map(({ messageId, message }) => [
    messageId,
    /^`([^`]*)`/.exec(message)?.[1] ?? null
  ])
}

describe("acronymCaseRule", () => {
  it("accepts acronyms in one case: plural, digits, adjacent acronyms, a leading lower-case acronym, words", () => {
    expect(
      findingsOf(`
const dataURLs = [], E2E = 1, UIFrontend = 2, HTTPAPIFamily = 3, uiTheme = 4, apiKey = 5
const gatewayURL = 6, sessionId = 7, isOk = 8, httpStatus = 9, UITheme = 10
function readURL<TValue>(urlText: string, ...ipcArgs: string[]): void {}
class IPCChannel { #privateURL = 1; uiState = 2; toJSON() {} }
interface UIState { gatewayURL: string; readUTF8(sampleRate: number): void }
type HTTPStatus = { statusText: string }
enum Kind { URL = "URL", PENDING = "PENDING", Ok = "Ok", Id = "Id" }
namespace IPCConstants {}
const options = { gatewayURL: 1 }
`)
    ).toEqual([])
  })

  it("reports each kind of declared name that writes an acronym in another case", () => {
    expect(
      findingsOf(`
const gatewayUrl = 1, { source: apiUrl } = input, [jsonData, rawJson] = list
function getUiState<TUrl>(httpUrl: string): void {}
class IpcChannel { uuidValue = 1; readUuid() {} get jsonText() { return "" } }
interface UiTheme { gatewayUrl: string; openUrl(apiUrl: string): void }
type Html = { cssUrl: string }
enum Url { Utf8 = "Utf8" }
namespace IpcNs {}
const options = { dataUrls: 1 }
try {} catch (uuidError) {}
`)
    ).toEqual([
      ["acronymCase", "gatewayUrl"],
      ["acronymCase", "apiUrl"],
      ["acronymCase", "rawJson"],
      ["acronymCase", "getUiState"],
      ["acronymCase", "TUrl"],
      ["acronymCase", "httpUrl"],
      ["acronymCase", "IpcChannel"],
      ["acronymCase", "readUuid"],
      ["acronymCase", "UiTheme"],
      ["acronymCase", "gatewayUrl"],
      ["acronymCase", "openUrl"],
      ["acronymCase", "apiUrl"],
      ["acronymCase", "Html"],
      ["acronymCase", "cssUrl"],
      ["acronymCase", "Url"],
      ["acronymCase", "Utf8"],
      ["acronymCase", "IpcNs"],
      ["acronymCase", "dataUrls"]
    ])
  })

  it("reports a word in capitals and a capital run that is no registered acronym", () => {
    expect(
      findingsOf(`
const sessionID = 1, isOK = 2, PCMValue = 3, sdpOffer = 4
enum Kind { ID = "ID", OK = "OK", SessionID = "SessionID" }
`)
    ).toEqual([
      ["capitalWord", "sessionID"],
      ["capitalWord", "isOK"],
      ["capitalRun", "PCMValue"],
      ["capitalWord", "SessionID"]
    ])
  })

  it("names the fixed name in its message", () => {
    expect(
      lintWithRule(acronymCaseRule, "const gatewayUrl = 1\n").map(
        ({ message }) => message
      )
    ).toEqual([
      "`gatewayUrl` writes the acronym `URL` as `Url`; the name is `gatewayURL` (STYLE.md 'Acronyms')."
    ])
  })

  it("checks the local of a default import, a namespace import and an import or export `as`", () => {
    expect(
      findingsOf(`
import Os from "node:os"
import * as ReactDom from "react-dom"
import { readJson as readJsonText, ipcMain } from "./files.js"
export { readJsonText as readJsonValue, apiUrl }
export * as UiParts from "./parts.js"
`)
    ).toEqual([
      ["acronymCase", "Os"],
      ["acronymCase", "ReactDom"],
      ["acronymCase", "readJsonText"],
      ["acronymCase", "readJsonValue"],
      ["acronymCase", "UiParts"]
    ])
  })

  it("skips references, shorthand, same-name specifiers, quoted and computed keys and names not made of words", () => {
    expect(
      findingsOf(`
import { ipcMain, RTCSdpType } from "electron"
export { ipcMain }
const { gatewayUrl } = config, { apiUrl = "" } = config
const options = { gatewayUrl, "apiUrl": 1, [ipcKey]: 2, ui_theme: 3 }
const MAX_URL_LENGTH = 1, voice_s2s = 2
interface Frame { "event_id": string }
readJsonSync(options.gatewayUrl)
`)
    ).toEqual([])
  })

  it("exempts a name marked external-value above it or above what holds it", () => {
    expect(
      findingsOf(`
// external-value: the freedesktop Notifications D-Bus method
const GetServerInformationID = 1
const event = {
  // external-value: OpenAI Realtime field name
  inputAudioUrl: 1
}
// external-value: OpenAI Realtime session schema
interface RealtimeSession { inputAudioUrl: string; modelId: string }
export const enum Fourcc {
  // external-value: the RIFF chunk id the WAVE format spells
  WAVE = "WAVE"
}
`)
    ).toEqual([])
  })

  it("reports the own name of a marked container, whose marker exempts its members", () => {
    expect(
      findingsOf(`
// external-value: HTTP header names (RFC 9110)
export enum HttpHeader {
  ContentMd5 = "content-md5"
}
// external-value: OpenAI Realtime session schema
interface RealtimeSessionUrl { inputAudioUrl: string }
// external-value: webpack option names
const webpackUrlOptions = { publicUrl: "" }
`).map(([messageId]) => messageId)
    ).toEqual(["acronymCase", "acronymCase", "acronymCase"])
  })

  it("reports an external-value marker without a reason, and keeps the name it marks", () => {
    expect(
      findingsOf(`
// external-value
const gatewayUrl = 1
`)
    ).toEqual([["markerWithoutReason", "external-value"]])
  })
})

describe("acronym-words", () => {
  it("splits a name into its words as written", () => {
    expect(
      [
        "PlaybackClearReason",
        "UIState",
        "dataURLs",
        "HTTPAPIFamily",
        "UTF8Frame",
        "voiceIPCPlugin",
        "HTTPStatus",
        "gatewayUrl",
        "ui_theme"
      ].map(wordsOf)
    ).toEqual([
      ["Playback", "Clear", "Reason"],
      ["UI", "State"],
      ["data", "URLs"],
      ["HTTP", "API", "Family"],
      ["UTF8", "Frame"],
      ["voice", "IPC", "Plugin"],
      ["HTTP", "Status"],
      ["gateway", "Url"],
      []
    ])
  })

  it("gives each name its one-case form", () => {
    const pairs = [
      ["IpcChannel", "IPCChannel"],
      ["gatewayUrl", "gatewayURL"],
      ["uiTheme", "uiTheme"],
      ["UiTheme", "UITheme"],
      ["dataUrls", "dataURLs"],
      ["Utf8", "UTF8"],
      ["voiceIpc", "voiceIPC"],
      ["HttpApi", "HTTPAPI"],
      ["sessionID", "sessionId"],
      ["isOK", "isOk"],
      ["PCMValue", "PCMValue"],
      ["ui-common", "ui-common"],
      ["GUARD_UI__LOCALE", "GUARD_UI__LOCALE"],
      ["_privateUrl", "_privateURL"]
    ]

    expect(pairs.map(([name]) => [name, acronymCasedName(name)])).toEqual(pairs)
  })

  it("tells each word's kind", () => {
    expect(
      ["sessionID", "PCMValue", "dataURLs"].map(name =>
        nameWords(name).map(({ kind, fixed }) => [kind, fixed])
      )
    ).toEqual([
      [
        [NameWordKind.Word, "session"],
        [NameWordKind.CapitalWord, "Id"]
      ],
      [
        [NameWordKind.CapitalRun, "PCM"],
        [NameWordKind.Word, "Value"]
      ],
      [
        [NameWordKind.Word, "data"],
        [NameWordKind.Acronym, "URLs"]
      ]
    ])
  })
})
