/**
 * The acronyms of these libraries, and how a name splits into its words
 * (`STYLE.md 'Acronyms'`). An acronym's letters share one
 * case: all capitals in a PascalCase position (`UITheme`, `IPCChannel`), all
 * lower case as the first word of a lower-camel name (`uiTheme`), all capitals
 * after it (`gatewayURL`). A plural keeps a lower-case `s` (`dataURLs`), digits
 * stay with the acronym that holds them (`UTF8`, `E2E`), and adjacent acronyms
 * stand together (`HTTPAPI`). A word is never written in capitals.
 *
 * This module is the one registry and the one word splitter: every lint rule
 * that splits a name into words reads it, so no two rules can disagree about
 * where a word ends or about what an acronym is.
 */

import { isDefined, isNil } from "./predicates.mjs"

/**
 * The acronyms: names made of the initial letters of several words (or a
 * letter-digit shorthand) and read as those letters. Only acronyms that occur
 * in the libraries are listed: an entry forces its capitals on every word
 * that spells it (`REST` would force `Rest`).
 */
export const Acronyms = [
    "API",
    "CJS",
    "CLI",
    "CPU",
    "CSS",
    "CWD",
    "DI",
    "DOM",
    "E2E",
    "ESM",
    "HTML",
    "HTTP",
    "IIFE",
    "IO",
    "IPC",
    "ISO",
    "JSON",
    "JSX",
    "OS",
    "PID",
    "TS",
    "TSX",
    "TTL",
    "UI",
    "UPM",
    "URL",
    "UTC",
    "UTF",
    "UUID",
    "VM",
    "XML",
    "YAML"
  ],
  /**
   * Words that look like acronyms and are none: a clipping or a numeronym of
   * one word (`Id`, `I18n`), a unit symbol (`Ms`, `Px`), and a tool or product
   * name written as one word (`Zod`, `Jsdoc`). Each is written as a word,
   * never in capitals (`sessionId`, not `sessionID`).
   */
  NotAcronyms = [
    "Ok",
    "Id",
    "Fs",
    "Ms",
    "Ns",
    "Px",
    "I18n",
    "Tsc",
    "Jscpd",
    "Jsdoc",
    "Ctx",
    "Ctor",
    "Op",
    "Base64"
  ]

/** What a word of a name is, as `nameWords` reads it. */
export const NameWordKind = {
  /** An ordinary word, or a single capital. */
  Word: "Word",
  /** A registered acronym, in whichever case the name writes it. */
  Acronym: "Acronym",
  /** A word of `NotAcronyms` written in capitals (`ID`). */
  CapitalWord: "CapitalWord",
  /** A run of capitals that is neither: an acronym nobody registered. */
  CapitalRun: "CapitalRun"
}

/** The characters that may stand before and after the words of a name. */
const AffixPattern = /^([_$]*)(.*?)([_$]*)$/,
  /** A name whose core is made of words: letters and digits only. */
  WordsCorePattern = /^[A-Za-z][A-Za-z0-9]*$/,
  /** A capital letter. */
  UpperPattern = /[A-Z]/,
  /** A lower-case letter. */
  LowerPattern = /[a-z]/,
  /** A digit. */
  DigitPattern = /[0-9]/,
  /** Every digit of a word. */
  DigitsPattern = /[0-9]/g,
  /** The digits a text starts with, none included. */
  LeadingDigitsPattern = /^[0-9]*/,
  /** The digits a word ends with. */
  TrailingDigitsPattern = /[0-9]+$/,
  /** The plural ending of an acronym. */
  PluralSuffix = "s",
  /** The acronyms, for lookup. */
  AcronymSet = new Set(Acronyms),
  /** The acronyms that hold a digit (`S2S`): no run of letters spells them. */
  DigitAcronyms = Acronyms.filter(acronym => DigitPattern.test(acronym)),
  /** The words that are no acronyms, by their spelling in capitals. */
  NotAcronymsByCapitals = new Map(
    NotAcronyms.map(word => [word.toUpperCase(), word])
  )

/** True when `char` is the given kind of character; false past the end. */
function isChar(pattern, char) {
  return isDefined(char) && pattern.test(char)
}

/** True when a word may end before `core[index]`: the end, or a capital. */
function isWordEnd(core, index) {
  return index === core.length || isChar(UpperPattern, core[index])
}

/** True when a plural `s` stands at `core[index]` and ends its word. */
function isPluralAt(core, index) {
  return core[index] === PluralSuffix && isWordEnd(core, index + 1)
}

/** True when the letters of `text` share one case, or only the first is a capital. */
function isOneCase(text) {
  const letters = text.replace(DigitsPattern, ""),
    rest = letters.slice(1)

  return rest === rest.toLowerCase() || letters === letters.toUpperCase()
}

/**
 * The acronyms a run of capitals is made of (`AIGA` is `AI`, `GA`), or
 * nothing when the run is not made of acronyms.
 */
function acronymsOfRun(run) {
  // segments[end] holds the acronyms of run.slice(0, end), when it has any
  const segments = [[]]

  for (let end = 1; end <= run.length; end++) {
    for (let start = 0; start < end; start++) {
      const part = run.slice(start, end)

      if (isDefined(segments[start]) && AcronymSet.has(part)) {
        segments[end] = [...segments[start], part]
        break
      }
    }
  }
  return segments[run.length]
}

/** A word of the given kind, as the name writes it (`text`), with what else is known of it. */
function nameWord(kind, text, details = {}) {
  return { kind, text, acronym: null, word: null, plural: false, ...details }
}

/** The word of `acronym` the name writes as `text`: the acronym, its digits, then a plural `s` when `plural`. */
function acronymWord(text, acronym, plural = false) {
  return nameWord(NameWordKind.Acronym, text, { acronym, plural })
}

/**
 * The words of a run of capitals, `run`: a single capital is a word of its
 * own; a longer run is its acronyms, or the word it spells in capitals, or
 * the run itself when nobody registered it. `tail` (digits, a plural `s`)
 * stays with the last word.
 */
function capitalRunWords(run, tail = "", plural = false) {
  const acronyms = acronymsOfRun(run),
    word = NotAcronymsByCapitals.get(run)

  if (run.length === 1) {
    return [nameWord(NameWordKind.Word, run + tail)]
  }
  if (isDefined(acronyms)) {
    return acronyms.map((acronym, index) =>
      index === acronyms.length - 1
        ? acronymWord(acronym + tail, acronym, plural)
        : acronymWord(acronym, acronym)
    )
  }
  return [
    isNil(word)
      ? nameWord(NameWordKind.CapitalRun, run + tail, { plural })
      : nameWord(NameWordKind.CapitalWord, run + tail, { word, plural })
  ]
}

/**
 * The word that starts with a capital and goes on in lower case (`Url`,
 * `Pcm16`, `Urls`, `State`), or the lower-case first word of a name (`url`,
 * `pcm16`): an acronym when its letters spell one, with its digits or its
 * plural `s`.
 */
function casedWord(text) {
  const digits = TrailingDigitsPattern.exec(text)?.[0] ?? "",
    stem = text.slice(0, text.length - digits.length),
    capitals = stem.toUpperCase(),
    singular = capitals.slice(0, -1)

  if (NotAcronymsByCapitals.has(text.toUpperCase())) {
    return nameWord(NameWordKind.Word, text)
  }
  if (AcronymSet.has(capitals)) {
    return acronymWord(text, capitals)
  }
  return digits === "" &&
    stem.endsWith(PluralSuffix) &&
    AcronymSet.has(singular)
    ? acronymWord(text, singular, true)
    : nameWord(NameWordKind.Word, text)
}

/** The end of the digits, and of the lower-case letters after them, from `index`. */
function digitTailEnd(core, index) {
  let end = index

  while (isChar(DigitPattern, core[end])) {
    while (isChar(DigitPattern, core[end])) {
      end++
    }
    while (isChar(LowerPattern, core[end])) {
      end++
    }
  }
  return end
}

/** The words that start at `core[index]`, and where the next word starts. */
function wordsAt(core, index) {
  const digitAcronym = DigitAcronyms.find(acronym => {
    const text = core.slice(index, index + acronym.length),
      end = index + acronym.length

    return (
      text.toUpperCase() === acronym &&
      isOneCase(text) &&
      (isWordEnd(core, end) || isPluralAt(core, end))
    )
  })
  let end = index

  if (isDefined(digitAcronym)) {
    const plural = isPluralAt(core, index + digitAcronym.length)

    end = index + digitAcronym.length + (plural ? 1 : 0)
    return {
      end,
      words: [acronymWord(core.slice(index, end), digitAcronym, plural)]
    }
  }
  while (isChar(UpperPattern, core[end])) {
    end++
  }
  if (end - index < 2) {
    // a capitalized word, a single capital, or the lower-case first word
    end = Math.max(end, index + 1)
    while (isChar(LowerPattern, core[end])) {
      end++
    }
    end = digitTailEnd(core, end)
    return { end, words: [casedWord(core.slice(index, end))] }
  }

  const run = core.slice(index, end),
    plural = isPluralAt(core, end)

  if (!isChar(LowerPattern, core[end]) || plural) {
    const acronyms = acronymsOfRun(run),
      head = run.slice(0, -1)

    if (
      plural &&
      isNil(acronyms) &&
      !NotAcronymsByCapitals.has(run) &&
      (head.length === 1 || isDefined(acronymsOfRun(head)))
    ) {
      // `UIAs`: the acronym `UI`, then the word `As`
      return { end: end - 1, words: capitalRunWords(head) }
    }

    const tailEnd = plural
      ? end + 1
      : end + LeadingDigitsPattern.exec(core.slice(end))[0].length

    return {
      end: tailEnd,
      words: capitalRunWords(run, core.slice(end, tailEnd), plural)
    }
  }
  // `HTTPStatus`: the last capital starts the next word
  return { end: end - 1, words: capitalRunWords(run.slice(0, -1)) }
}

/**
 * The parts of a name: the `_` and `$` before and after it, and its words in
 * between. A name that is not made of words (snake_case, UPPER_SNAKE,
 * kebab-case, a name with `$` inside) has no words: it keeps its form.
 */
function nameParts(name) {
  const [, prefix, core, suffix] = AffixPattern.exec(name),
    words = []

  if (WordsCorePattern.test(core)) {
    for (let index = 0; index < core.length;) {
      const next = wordsAt(core, index)

      words.push(...next.words)
      index = next.end
    }
  }
  return { prefix, core, suffix, words }
}

/** How the rule writes `word`, the word at `index` of a name that starts in lower case or not. */
function fixedWord(word, index, startsLower) {
  const { kind, text, acronym, plural } = word,
    tail = isNil(acronym)
      ? ""
      : text.slice(acronym.length, text.length - (plural ? 1 : 0))

  if (kind === NameWordKind.Acronym) {
    return (
      (index === 0 && startsLower ? acronym.toLowerCase() : acronym) +
      tail +
      (plural ? PluralSuffix : "")
    )
  }
  return kind === NameWordKind.CapitalWord
    ? word.word + text.slice(word.word.length)
    : text
}

/**
 * The words of `name`, each with what it is (`NameWordKind`), how the name
 * writes it (`text`) and how the rule writes it (`fixed`): `gatewayUrl` is
 * the word `gateway` and the acronym `URL` written `Url`, fixed `URL`.
 */
export function nameWords(name) {
  const { core, words } = nameParts(name),
    startsLower = LowerPattern.test(core.slice(0, 1))

  return words.map((word, index) => ({
    ...word,
    fixed: fixedWord(word, index, startsLower)
  }))
}

/**
 * The words of `name` as it writes them: `PlaybackClearReason` is `Playback`,
 * `Clear`, `Reason`; `UIState` is `UI`, `State`; `dataURLs` is `data`, `URLs`;
 * `OpenAIGAFamily` is `Open`, `AI`, `GA`, `Family`. A name that is not made
 * of words (snake_case, kebab-case) has none.
 */
export function wordsOf(name) {
  return nameParts(name).words.map(({ text }) => text)
}

/**
 * `name` with every acronym in its one case and every word of `NotAcronyms`
 * as a word: `IpcChannel` is `IPCChannel`, `gatewayUrl` is `gatewayURL`,
 * `uiTheme` stays, `sessionID` is `sessionId`. A capital run nobody registered
 * stays as it is (the lint rule reports it), and so does a name that is not
 * made of words.
 */
export function acronymCasedName(name) {
  const { prefix, suffix, words } = nameParts(name)

  return words.length === 0
    ? name
    : `${prefix}${nameWords(name)
        .map(({ fixed }) => fixed)
        .join("")}${suffix}`
}
