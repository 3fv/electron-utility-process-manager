import { describe, expect, it } from "@jest/globals"

import { noOwnTypeRefinementRule } from "../../scripts/lint/no-own-type-refinement-rule.mjs"
import { messageIdsOf } from "../helpers/lint/rule-linter.mjs"

/** The message ids the rule reports for `code`, in source order. */
function reported(code) {
  return messageIdsOf(noOwnTypeRefinementRule, code)
}

describe("noOwnTypeRefinementRule", () => {
  it("accepts one refinement of a library type, in an extends clause or a type", () => {
    expect(
      reported(`
import type { BoxProps } from "@mui/material"
import type { ComponentProps } from "react"
import sherpa from "sherpa-onnx-node"

export interface ConversationProps extends Omit<BoxProps, "children"> {}
export type SectionProps = Omit<ComponentProps<"section">, "children">
export type BridgeWindow = Pick<Window, "name">
export type SpotterModule = Pick<typeof sherpa, "KeywordSpotter">
`)
    ).toEqual([])
  })

  it("reports a nested refinement, also through a type alias of the file", () => {
    expect(
      reported(`
import type { AlertProps, DialogProps } from "@mui/material"

export interface ReviewProps
  extends Omit<Omit<DialogProps, "children">, "open"> {}

type NoticeAlertProps = Omit<AlertProps, "children">
export interface ResumeNoticeProps extends Omit<NoticeAlertProps, "action"> {}
`)
    ).toEqual(["nestedRefinement", "nestedRefinement"])
  })

  it("reports a refinement of a type the workspace declares", () => {
    expect(
      reported(`
import type { ActivityOverlayWidgetProps } from "./Overlay.js"
import type { StageProps } from "./Stage.js"
import { z } from "zod"

interface Frame { type: string; responseId: string }
const ToolCallSchema = z.object({ type: z.string(), callId: z.string() })
const Defaults = { timeoutMs: 1, retries: 2 }

export interface MeteredProps extends Omit<ActivityOverlayWidgetProps, "level"> {}
export interface ViewProps extends Omit<StageProps, "children"> {}
export type FrameBody = Omit<Frame, "type">
export type ToolCallEntry = Omit<z.infer<typeof ToolCallSchema>, "type">
export type Timing = Pick<typeof Defaults, "timeoutMs">
export type Body<F extends Frame> = Omit<F, "type">
`)
    ).toEqual(Array(6).fill("workspaceRefinement"))
  })

  it("treats a type imported from another package as that package's, whatever its specifier", () => {
    expect(
      reported(`
import type { OverlayProps } from "@yayalabs/plugin-sdk"
import type { ScopedProps } from "@scope/other-package"
import type { BoxProps } from "other-package"

export interface MeteredProps extends Omit<OverlayProps, "level"> {}
export type Scoped = Omit<ScopedProps, "children">
export type Boxed = Pick<BoxProps, "children">
`)
    ).toEqual([])
  })

  it("reads through the utilities that keep a type's own members", () => {
    expect(
      reported(`
import type { BoxProps } from "@mui/material"

interface Store { getState(): object; dispatch(): void }

export type Rest = Omit<Partial<Store>, "getState">
export type Library = Omit<Partial<BoxProps>, "children">
`)
    ).toEqual(["workspaceRefinement"])
  })

  it("reports Exclude and Extract that cut the members of a workspace union", () => {
    expect(
      reported(`
enum ProviderErrorKind { CapacityBusy = "CapacityBusy", Other = "Other" }
interface PluginClient { provide(): void; getPlugin(): void }

export type SlotErrorKind = Exclude<ProviderErrorKind, ProviderErrorKind.CapacityBusy>
export type Provide = Extract<keyof PluginClient, "provide">
`)
    ).toEqual(["workspaceRefinement", "workspaceRefinement"])
  })

  it("reports a hand-written refinement: a key-dropping mapped type, a key query and a filtering conditional", () => {
    expect(
      reported(`
interface Frame { type: string; responseId: string }
enum Channel { Get = "Get", Changed = "Changed" }
interface Specs { [Channel.Get]: { request: string }; [Channel.Changed]: { payload: string } }

export type FrameBody = { [Key in keyof Frame as Key extends "type" ? never : Key]: Frame[Key] }
export type InvokeChannel = {
  [Name in Channel]: Specs[Name] extends { request: string } ? Name : never
}[Channel]
export type Kept<Type> = Type extends string ? Type : never
`)
    ).toEqual([
      "workspaceRefinement",
      "workspaceRefinement",
      "workspaceRefinement"
    ])
  })

  it("accepts mapped and conditional types that keep every member or read another type", () => {
    expect(
      reported(`
interface Frame { type: string }
type FramesByType = { [Each in Frame as Each["type"]]: Each }
type Members<Type> = { [Key in keyof Type]: Type[Key] }
type MethodArgs<Method> = Method extends (...args: infer Args) => void ? Args : never
export type { FramesByType, Members, MethodArgs }
`)
    ).toEqual([])
  })

  it("reports a zod schema's pick or omit of a workspace schema, and a nested one", () => {
    expect(
      reported(`
import { PluginHealthSchema } from "./Health.js"
import { UIConfigSchema } from "./CoreConfig.js"
import { z } from "zod"

const PluginsConfigSchema = z.strictObject({ slots: z.string(), paths: z.string() })

export const EntryHealthSchema = PluginHealthSchema.pick({ state: true })
export const ShortcutsSchema = UIConfigSchema.pick({ wakeShortcut: true })
export const RuntimeSchema = PluginsConfigSchema.omit({ slots: true })
export const PathsSchema = RuntimeSchema.pick({ paths: true })
`)
    ).toEqual([
      "workspaceRefinement",
      "workspaceRefinement",
      "workspaceRefinement",
      "nestedRefinement"
    ])
  })

  it("accepts a schema built on a base, a library schema's pick and lodash's pick", () => {
    expect(
      reported(`
import { pick } from "lodash"
import { LibrarySchema } from "some-library"
import { ScopedSchema } from "@yayalabs/models"
import { z } from "zod"

const RuntimeSchema = z.strictObject({ paths: z.string() })
export const PluginsSchema = z.strictObject({ slots: z.string(), ...RuntimeSchema.shape })
export const ExtendedSchema = RuntimeSchema.extend({ timeoutMs: z.number() })
export const LibraryPart = LibrarySchema.pick({ id: true })
export const ScopedPart = ScopedSchema.omit({ id: true })
export const runtime = pick({ slots: "a", paths: "b" }, ["paths"])
`)
    ).toEqual([])
  })

  it("leaves a type the file declares under a utility's name alone", () => {
    expect(
      reported(`
interface Frame { type: string }
type Omit<Type, Key> = Type & { omitted: Key }
export type Marked = Omit<Frame, "type">
`)
    ).toEqual([])
  })

  it("accepts a refinement under an exception comment with a reason, and reports the comment without one", () => {
    expect(
      reported(`
interface Config { a: string }

// type-refinement: asserts the shape a pattern of the style guide promises
export type Rest = Omit<Config, "a">

// type-refinement
export type Other = Omit<Config, "a">
`)
    ).toEqual(["exceptionWithoutReason"])
  })
})
