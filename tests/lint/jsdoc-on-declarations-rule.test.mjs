import { describe, expect, it } from "@jest/globals"

import { jsdocOnDeclarationsRule } from "../../scripts/lint/jsdoc-on-declarations-rule.mjs"
import { lintWithRule } from "../helpers/lint/rule-linter.mjs"

/** The names of the declarations the rule reports for `code`, in source order. */
function undocumentedIn(code) {
  return lintWithRule(jsdocOnDeclarationsRule, code).map(
    ({ message }) => message.split("`")[1]
  )
}

describe("jsdocOnDeclarationsRule", () => {
  it("accepts documented declarations and members", () => {
    expect(
      undocumentedIn(`
/** The size of a frame. */
export const FrameSize = 1,
  /** The size of a header. */
  HeaderSize = 2

/** A frame kind. */
export enum FrameKind {
  /** Audio samples. */
  audio = "audio"
}

/** What a reader takes. */
export interface ReaderInput {
  /** Where frames come from. */
  source: string
}

/** Reads frames. */
@Sealed()
export class FrameReader {
  /** The frames read so far. */
  private count = 0

  /**
   * @param source where frames come from
   */
  constructor(private readonly source: string) {}

  /** The next frame. */
  read(kind: FrameKind.audio): string
  read(kind: FrameKind): string {
    const local = this.source
    return local + kind
  }

  /** The number of frames read. */
  get total(): number {
    return this.count
  }
  set total(value: number) {
    this.count = value
  }
}
`)
    ).toEqual([])
  })

  it("reports every undocumented declaration, private members and later declarators included", () => {
    expect(
      undocumentedIn(`
const FrameSize = 1,
  HeaderSize = 2
export enum FrameKind { audio = "audio" }
export interface ReaderInput { source: string; read(): void }
export type ReaderId = string
export namespace Readers { export function open(): void {} }
export class FrameReader {
  private count = 0
  constructor(private readonly source: string, label: string) {}
  private read(): void {
    function nested(): void {}
  }
}
`)
    ).toEqual([
      "FrameSize",
      "HeaderSize",
      "FrameKind",
      "audio",
      "ReaderInput",
      "source",
      "read",
      "ReaderId",
      "Readers",
      "open",
      "FrameReader",
      "count",
      "constructor",
      "source",
      "read",
      "nested"
    ])
  })

  it("does not check local variables, object literal members and augmentation blocks", () => {
    expect(
      undocumentedIn(`
/** The readers by kind. */
export const Readers = {
  audio: 1,
  open(): void {
    const local = 1
  }
}
declare global {
  /** The page's bridge. */
  interface Window {
    /** The bridge. */
    bridge: string
  }
}
for (const reader of [Readers]) {
  reader.open()
}
`)
    ).toEqual([])
  })

  it("does not take a plain comment for JSDoc", () => {
    expect(
      undocumentedIn(`
// The size of a frame.
export const FrameSize = 1
/* The size of a header. */
export const HeaderSize = 2
`)
    ).toEqual(["FrameSize", "HeaderSize"])
  })
})
