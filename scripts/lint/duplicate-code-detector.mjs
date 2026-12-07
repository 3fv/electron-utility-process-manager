/**
 * Finds the duplicated blocks of a source tree for the ESLint rule
 * `standard/no-duplicate-code` (`no-duplicate-code-rule.mjs`, whose header
 * states the rule). `jscpd` finds the clone pairs; the TypeScript syntax tree
 * decides which lines count and which literals may differ.
 */

import { spawnSync } from "node:child_process"
import Fs from "node:fs"
import Path from "node:path"
import ts from "typescript"
import { isDefined, isNil } from "./predicates.mjs"

import { ExcludedDirNames, listScanPaths } from "./lint-source-files.mjs"

/** The fewest code lines of a block that may not occur twice. */
const PairMinCodeLines = 8,
  /** The fewest code lines of a block that may not occur three times. */
  GroupMinCodeLines = 5,
  /** The fewest occurrences of a `GroupMinCodeLines` block that are reported. */
  GroupMinOccurrences = 3,
  /** The share of lines two ranges must have in common to be one block. */
  SameBlockOverlap = 0.8,
  /**
   * The fewest tokens of a block. The rule text has no token floor; this one
   * keeps runs of one- and two-token lines (closing brackets, single names,
   * `key: value` rows) from counting as blocks. The rule's header records the
   * measurement behind the value.
   */
  MinTokens = 40,
  /**
   * `jscpd` keeps a clone only when it spans more lines than `--min-lines`,
   * so that option is one less than the fewest lines of a block.
   */
  JscpdMinLinesOffset = 1,
  /** The formats scanned: TypeScript and JavaScript, as ESLint lints both. */
  Formats = "typescript,tsx,javascript,jsx",
  /** The `jscpd` executable, relative to the root of the scanned tree's workspace. */
  JscpdBinSubpath = Path.join("node_modules", ".bin", "jscpd"),
  /** The report of the run in which literal values must match. */
  LiteralsSignificantReport = "literals-significant",
  /** The report of the run in which every literal equals every other. */
  LiteralsIgnoredReport = "literals-ignored",
  /** The extension `jscpd` gives its JSON report. */
  ReportExtension = ".json",
  /** A line that is only a comment, or part of a block comment. */
  CommentLinePattern = /^\s*(\/\/|\/\*|\*)/,
  /** Runs of white space, which do not distinguish two JSX texts. */
  WhiteSpacePattern = /\s+/g,
  /** A name that starts with a capital: an enum, a namespace or a class. */
  CapitalizedPattern = /^[A-Z]/,
  /** The token kinds whose text is a literal value. */
  LiteralKinds = new Set([
    ts.SyntaxKind.StringLiteral,
    ts.SyntaxKind.NumericLiteral,
    ts.SyntaxKind.BigIntLiteral,
    ts.SyntaxKind.NoSubstitutionTemplateLiteral,
    ts.SyntaxKind.TemplateHead,
    ts.SyntaxKind.TemplateMiddle,
    ts.SyntaxKind.TemplateTail,
    ts.SyntaxKind.RegularExpressionLiteral,
    ts.SyntaxKind.JsxText
  ])

/** True for a statement no function can replace. */
function isDeclaration(node) {
  return (
    ts.isImportDeclaration(node) ||
    ts.isImportEqualsDeclaration(node) ||
    ts.isExportDeclaration(node) ||
    ts.isTypeAliasDeclaration(node) ||
    ts.isInterfaceDeclaration(node) ||
    ts.isEnumDeclaration(node)
  )
}

/**
 * True when a literal is data, where its value stays significant, rather than
 * executable code, where it is a value a parameter can carry. The nearest
 * enclosing construct decides:
 *
 * - data: an object or array literal (also one passed as an argument inside a
 *   function, with every call nested in it, such as a schema builder chain);
 *   a type; an import, export or enum; a class field initializer; a variable
 *   statement at module or namespace level (`const Limit = 5`, a template, a
 *   `z.enum([...])` call);
 * - code: a function, method, accessor, constructor or class static block and
 *   an arrow function with a block body (parameters and body), and a statement
 *   at module or namespace level that is not a variable statement (a call,
 *   control flow).
 *
 * An arrow function with an expression body does not decide: `t => t("key")`
 * as a value of a table is that table's data, and `x => x + 1` inside a
 * function is that function's code. One that is itself a module-level
 * constant is code.
 *
 * A string passed to a call that also takes a function names that function:
 * the title of a test or a suite, the event of a listener, the name of a
 * command. It is the callback's identity, not a value a parameter carries,
 * and is data.
 */
function isDataLiteral(node) {
  const expression = ts.isTemplateSpan(node.parent)
    ? node.parent.parent
    : ts.isTemplateExpression(node.parent)
      ? node.parent
      : node

  return (
    ((ts.isStringLiteralLike(expression) ||
      ts.isTemplateExpression(expression)) &&
      namesCallback(expression)) ||
    isInData(node)
  )
}

/**
 * The member access `node` names a constant by, when it is one: `node` is the
 * member name of `IPCChannel.ConfigGet` or `Limits.Retry.max`, an access
 * that starts at a capitalized name (an enum, a namespace or a class). Null
 * otherwise.
 */
function constantAccessOf(node) {
  if (
    !ts.isIdentifier(node) ||
    !ts.isPropertyAccessExpression(node.parent) ||
    node.parent.name !== node
  ) {
    return null
  }

  let root = node.parent.expression

  while (ts.isPropertyAccessExpression(root)) {
    root = root.expression
  }
  return ts.isIdentifier(root) && CapitalizedPattern.test(root.text)
    ? node.parent
    : null
}

/**
 * True when `node` is the member name of a constant that stands where a data
 * literal would: the key or a value of a table (`[IPCChannel.ConfigGet]:`),
 * or the name of a callback (`handle(FrameType.VoiceState, frame => ...)`).
 * An enum member is the literal it holds, so two rows that differ in it are
 * different rows, not copies.
 */
function isDataName(node) {
  const access = constantAccessOf(node)

  return isDefined(access) && (namesCallback(access) || isInData(access))
}

/** True when `expression` is an argument of a call that also takes a function. */
function namesCallback(expression) {
  const call = expression.parent

  return (
    ts.isCallExpression(call) &&
    call.arguments.includes(expression) &&
    call.arguments.some(
      argument =>
        ts.isArrowFunction(argument) || ts.isFunctionExpression(argument)
    )
  )
}

/** True when `node` stands in data, as `isDataLiteral` defines it. */
function isInData(node) {
  let insideExpressionArrow = false

  for (let parent = node.parent; parent; parent = parent.parent) {
    if (
      ts.isTypeNode(parent) ||
      isDeclaration(parent) ||
      ts.isObjectLiteralExpression(parent) ||
      ts.isArrayLiteralExpression(parent) ||
      ts.isPropertyDeclaration(parent)
    ) {
      return true
    }
    if (ts.isArrowFunction(parent) && !ts.isBlock(parent.body)) {
      insideExpressionArrow = true
      continue
    }
    if (ts.isFunctionLike(parent) || ts.isClassStaticBlockDeclaration(parent)) {
      return false
    }
    if (ts.isVariableStatement(parent)) {
      return (
        !insideExpressionArrow &&
        (ts.isSourceFile(parent.parent) || ts.isModuleBlock(parent.parent))
      )
    }
  }
  return false
}

/** The scanned files, parsed once: lines, declaration lines and tokens. */
const sources = new Map()

/**
 * A source file as detection reads it:
 *
 * - `lines`: its lines;
 * - `declarationLines`: the lines (1-based) covered by import and export
 *   statements, type aliases, interfaces and enums, wherever they are declared;
 * - `tokens`: its tokens in order, each with its `start` offset, its `line`
 *   (1-based) and, for a literal, `literal: { text, data }`;
 * - `toOffset`: turns a byte offset of the file (what `jscpd` reports) into
 *   an offset of its text.
 */
function readSource(file) {
  if (!sources.has(file)) {
    const buffer = Fs.readFileSync(file),
      text = buffer.toString("utf8"),
      sourceFile = ts.createSourceFile(
        file,
        text,
        ts.ScriptTarget.Latest,
        true
      ),
      lineOf = position =>
        sourceFile.getLineAndCharacterOfPosition(position).line + 1,
      declarationLines = new Set(),
      tokens = []

    /** Records the declaration lines and the tokens of `node` and its children. */
    function visit(node) {
      if (
        (node.kind >= ts.SyntaxKind.FirstJSDocNode &&
          node.kind <= ts.SyntaxKind.LastJSDocNode) ||
        node.kind === ts.SyntaxKind.EndOfFileToken
      ) {
        return
      }
      if (isDeclaration(node)) {
        const first = lineOf(node.getStart(sourceFile)),
          last = lineOf(node.getEnd())

        Array.from({ length: last - first + 1 }, (_, index) =>
          declarationLines.add(first + index)
        )
      }

      const children = node.getChildren(sourceFile)

      if (children.length > 0) {
        children.forEach(visit)
        return
      }

      const start = node.getStart(sourceFile),
        tokenText = node.getText(sourceFile).replace(WhiteSpacePattern, " ")

      if (tokenText.trim() !== "") {
        tokens.push({
          start,
          line: lineOf(start),
          literal: LiteralKinds.has(node.kind)
            ? { text: tokenText, data: isDataLiteral(node) }
            : null,
          dataName: isDataName(node) ? tokenText : null
        })
      }
    }

    visit(sourceFile)
    sources.set(file, {
      lines: text.split("\n"),
      declarationLines,
      tokens,
      toOffset: byteOffset =>
        buffer.length === text.length
          ? byteOffset
          : buffer.subarray(0, byteOffset).toString("utf8").length
    })
  }
  return sources.get(file)
}

/** The code lines of an occurrence: nonblank, non-comment, not a declaration's. */
function codeLines({ name, start, end }) {
  const { lines, declarationLines } = readSource(name)

  return lines
    .slice(start - 1, end)
    .filter(
      (line, index) =>
        line.trim() !== "" &&
        !CommentLinePattern.test(line) &&
        !declarationLines.has(start + index)
    )
}

/** The tokens of an occurrence `jscpd` reported. */
function occurrenceTokens({ name, start, end, startLoc, endLoc }) {
  const { tokens, toOffset } = readSource(name)

  // A part cut out of a pair has lines only; a pair as `jscpd` reports it
  // has exact positions.
  if (isNil(startLoc)) {
    return tokens.filter(({ line }) => line >= start && line <= end)
  }

  const from = toOffset(startLoc.position),
    to = toOffset(endLoc.position)

  return tokens.filter(token => token.start >= from && token.start < to)
}

/**
 * The parts of the two occurrences of `sides` (`{ occurrence, tokens }`) that
 * lie between the cut lines: the line before each occurrence, the lines of
 * each pair of `cutTokens` (one token per side) and the line after each
 * occurrence. A part is one entry per side, `{ name, start, end, tokenCount }`,
 * with the fields `describe(within, side)` adds, where `within(token)` is true
 * for a token of that side's part.
 */
function cutParts(sides, cutTokens, describe = () => ({})) {
  const cuts = [
    sides.map(({ occurrence }) => occurrence.start - 1),
    ...cutTokens.map(pair => pair.map(({ line }) => line)),
    sides.map(({ occurrence }) => occurrence.end + 1)
  ]

  return cuts.slice(1).map((cut, index) =>
    sides.map(({ occurrence, tokens }, side) => {
      const start = cuts[index][side] + 1,
        end = cut[side] - 1,
        within = ({ line }) => line >= start && line <= end

      return {
        name: occurrence.name,
        start,
        end,
        tokenCount: tokens.filter(within).length,
        ...describe(within, side)
      }
    })
  )
}

/**
 * The parts of a clone pair of the literal-insensitive run that are one block
 * under the rule: the pair is cut at every line where a data literal differs
 * between the two occurrences, and a part is kept when a literal of executable
 * code differs inside it (the other run finds the parts whose literals all
 * match) and it has `MinTokens` tokens or more. A pair whose two occurrences
 * do not hold the same number of literals cannot be compared and yields
 * nothing.
 */
function literalInsensitiveParts({ firstFile, secondFile }) {
  const sides = [firstFile, secondFile].map(occurrence => {
      const tokens = occurrenceTokens(occurrence)

      return { occurrence, tokens, literals: tokens.filter(t => t.literal) }
    }),
    [first, second] = sides

  if (first.literals.length !== second.literals.length) {
    return []
  }

  const differing = first.literals
      .map((token, index) => [token, second.literals[index]])
      .filter(([a, b]) => a.literal.text !== b.literal.text),
    isData = pair => pair.some(({ literal }) => literal.data),
    codeDifferences = differing.filter(pair => !isData(pair))

  return cutParts(sides, differing.filter(isData), (within, side) => ({
    differs: codeDifferences.some(pair => within(pair[side]))
  }))
    .filter(part =>
      part.every(
        ({ start, end, tokenCount, differs }) =>
          start <= end && differs && tokenCount >= MinTokens
      )
    )
    .map(([firstPart, secondPart]) => ({
      firstFile: firstPart,
      secondFile: secondPart
    }))
}

/**
 * The parts of a clone pair between the lines where its two occurrences name
 * different constants in data (`isDataName`): rows of a table keyed by enum
 * members are different rows. A part is kept when it still has `MinTokens`
 * tokens; a pair whose occurrences do not line up name for name is kept whole.
 */
function partsBetweenDataNames(pair) {
  const sides = [pair.firstFile, pair.secondFile].map(occurrence => {
      const tokens = occurrenceTokens(occurrence)

      return { occurrence, tokens, names: tokens.filter(t => t.dataName) }
    }),
    [first, second] = sides

  if (first.names.length !== second.names.length) {
    return [pair]
  }

  const differing = first.names
    .map((token, index) => [token, second.names[index]])
    .filter(([a, b]) => a.dataName !== b.dataName)

  if (differing.length === 0) {
    return [pair]
  }

  return cutParts(sides, differing)
    .filter(part =>
      part.every(
        ({ start, end, tokenCount }) => start <= end && tokenCount >= MinTokens
      )
    )
    .map(([firstFile, secondFile]) => ({ firstFile, secondFile }))
}

/** True when a pair is one repeating run of a file matched against itself. */
function sharesLines(a, b) {
  return a.name === b.name && a.start <= b.end && b.start <= a.end
}

/**
 * True when two occurrences are the same block of the same file: their line
 * ranges share at least `SameBlockOverlap` of the lines either one covers.
 */
function isSameBlock(a, b) {
  const shared = Math.min(a.end, b.end) - Math.max(a.start, b.start) + 1,
    covered = Math.max(a.end, b.end) - Math.min(a.start, b.start) + 1

  return a.name === b.name && shared / covered >= SameBlockOverlap
}

/**
 * Groups clone pairs into blocks: every occurrence linked to another by a
 * pair, directly or through the same lines, is one block.
 */
function groupOccurrences(pairs) {
  const groups = []

  pairs.forEach(({ firstFile, secondFile }) => {
    const pair = [firstFile, secondFile],
      touching = groups.filter(group =>
        group.some(known =>
          pair.some(occurrence => isSameBlock(known, occurrence))
        )
      ),
      merged = touching.flat()

    pair
      .filter(
        occurrence => !merged.some(known => isSameBlock(known, occurrence))
      )
      .forEach(occurrence => merged.push(occurrence))
    touching.forEach(group => groups.splice(groups.indexOf(group), 1))
    groups.push(merged)
  })
  return groups
}

/**
 * Runs `jscpd` over `scanSubpaths` of `rootDir` and returns the clone pairs of
 * its report `reportName` in `reportPath`. Identifiers match under consistent
 * renaming; `extraArgs` adds the options of one run.
 */
function detectClonePairs(
  { rootDir, scanSubpaths, reportPath, jscpdBin },
  reportName,
  extraArgs
) {
  const { status, error, stderr } = spawnSync(
    jscpdBin,
    [
      ...listScanPaths(rootDir, scanSubpaths),
      "--format",
      Formats,
      "--ignore",
      ExcludedDirNames.map(name => `**/${name}/**`).join(","),
      "--min-lines",
      String(GroupMinCodeLines - JscpdMinLinesOffset),
      "--min-tokens",
      String(MinTokens),
      "--mode",
      "weak",
      "--ignore-identifiers",
      ...extraArgs,
      "--absolute",
      "--reporters",
      "json",
      "--output",
      reportPath,
      "--report-name",
      reportName,
      "--exit-code",
      "0",
      "--silent"
    ],
    { cwd: rootDir, encoding: "utf8" }
  )

  if (error || status !== 0) {
    throw new Error(`jscpd failed (status ${status}): ${stderr}`, {
      cause: error
    })
  }
  return JSON.parse(
    Fs.readFileSync(
      Path.join(reportPath, `${reportName}${ReportExtension}`),
      "utf8"
    )
  ).duplicates
}

/**
 * The duplicated blocks of the TypeScript and JavaScript sources under `scanSubpaths` of
 * `rootDir` that reach a threshold of the rule, by file: each entry is one
 * occurrence in that file, with all the block's `occurrences`
 * (`{ name, start, end }`, lines 1-based) and its `codeLineCount`.
 * `workspacePath` holds the `jscpd` executable, and `reportPath` receives the
 * two `jscpd` reports.
 */
export function detectDuplicateBlocks({
  rootDir,
  scanSubpaths,
  reportPath,
  workspacePath = rootDir
}) {
  const run = {
      rootDir,
      scanSubpaths,
      reportPath,
      jscpdBin: Path.join(workspacePath, JscpdBinSubpath)
    },
    blocksByFile = new Map()

  Fs.rmSync(reportPath, { recursive: true, force: true })
  groupOccurrences(
    [
      ...detectClonePairs(run, LiteralsSignificantReport, []),
      ...detectClonePairs(run, LiteralsIgnoredReport, [
        "--ignore-literals"
      ]).flatMap(literalInsensitiveParts)
    ]
      .flatMap(partsBetweenDataNames)
      .filter(
        ({ firstFile, secondFile }) => !sharesLines(firstFile, secondFile)
      )
  )
    .map(occurrences => ({
      occurrences,
      codeLineCount: Math.min(
        ...occurrences.map(occurrence => codeLines(occurrence).length)
      )
    }))
    .filter(
      ({ occurrences, codeLineCount }) =>
        codeLineCount >= PairMinCodeLines ||
        (codeLineCount >= GroupMinCodeLines &&
          occurrences.length >= GroupMinOccurrences)
    )
    .forEach(block =>
      block.occurrences.forEach(occurrence =>
        blocksByFile.set(occurrence.name, [
          ...(blocksByFile.get(occurrence.name) ?? []),
          { ...block, occurrence }
        ])
      )
    )
  return blocksByFile
}
