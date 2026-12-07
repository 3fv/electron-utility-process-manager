import { describe, expect, it } from "@jest/globals"
import Path from "node:path"
import ts from "typescript"
import { RepositoryFiles } from "./RepositoryFiles"

/** The names and handles tracked text never holds, outside the allow-list. */
const HandlePattern = /jglanz|densebrain|Jonathan Glanz/i,
  /** The labels of a working session or a plan that a file path never holds. */
  PathLabelPatterns = [/\b[Mm][0-9]+[-_]/, /T-S[0-9]/],
  /** The labels that neither Markdown nor a code comment holds. */
  TextLabelPatterns = [
    /§/,
    /\bM[0-9]+\b/,
    /T-S[0-9]/,
    /\bAC[0-9]+\b/,
    /\bA-[0-9]+\b/,
    /\bD-[A-E]\b/,
    /\bG[1-3]\b/,
    /\bP[1-5]\b/,
    /\b[BCD][1-3]\b/,
    /\bF1\b/
  ],
  /** The files that may hold a handle: this file, which spells the patterns, and licenses. */
  HandleAllowedFilePatterns = [
    /^tests\/standard\/TrackedText\.test\.ts$/,
    /(^|\/)licen[sc]e[^/]*$/i
  ],
  /** The text files the checks skip. */
  SkippedFiles = ["pnpm-lock.yaml"]

/**
 * The text of a file as the handle check reads it; a manifest's `author` field
 * is the one place its name may appear.
 *
 * @param file the file, relative to the root
 * @returns the text to check
 */
function readCheckedText(file: string): string {
  const text = RepositoryFiles.readText(file)

  return Path.posix.basename(file) === "package.json"
    ? JSON.stringify({ ...JSON.parse(text), author: "" })
    : text
}

/**
 * The comments of a TypeScript or JavaScript source.
 *
 * @param file the file's name
 * @param text the file's text
 * @returns the text of each comment
 */
function listComments(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true),
    starts = new Set<number>(),
    comments: string[] = [],
    visit = (node: ts.Node) => {
      ;[node.getFullStart(), node.getEnd()].forEach(position => {
        const ranges = [
          ...(ts.getLeadingCommentRanges(text, position) ?? []),
          ...(ts.getTrailingCommentRanges(text, position) ?? [])
        ]

        ranges
          .filter(range => !starts.has(range.pos))
          .forEach(range => {
            starts.add(range.pos)
            comments.push(text.slice(range.pos, range.end))
          })
      })
      node.getChildren(source).forEach(visit)
    }

  visit(source)
  return comments
}

/**
 * The tracked files that are text and not skipped.
 *
 * @returns the files, relative to the root
 */
function listTextFiles(): string[] {
  return RepositoryFiles.list().filter(
    file =>
      !SkippedFiles.includes(file) && RepositoryFiles.readText(file).length > 0
  )
}

describe("tracked text", () => {
  it("holds no carriage return", () => {
    const offending = listTextFiles().filter(file =>
      RepositoryFiles.readText(file).includes("\r")
    )

    expect(offending).toEqual([])
  })

  it("has no session or plan label in a file path", () => {
    const offending = RepositoryFiles.list().filter(file =>
      PathLabelPatterns.some(pattern => pattern.test(file))
    )

    expect(offending).toEqual([])
  })

  it("has no session or plan label in Markdown or a code comment", () => {
    const offending = listTextFiles().flatMap(file => {
      const text = RepositoryFiles.readText(file),
        extension = Path.extname(file),
        parts = RepositoryFiles.CodeExtensions.includes(extension)
          ? listComments(file, text)
          : extension === ".md"
            ? [text]
            : []

      return parts
        .flatMap(part =>
          TextLabelPatterns.filter(pattern => pattern.test(part))
        )
        .map(pattern => `${file}: ${pattern}`)
    })

    expect(offending).toEqual([])
  })

  it("has no personal handle or name outside the allow-list", () => {
    const offending = listTextFiles()
      .filter(
        file => !HandleAllowedFilePatterns.some(pattern => pattern.test(file))
      )
      .filter(file => HandlePattern.test(readCheckedText(file)))

    expect(offending).toEqual([])
  })
})
