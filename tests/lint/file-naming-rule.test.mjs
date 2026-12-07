import Path from "node:path"

import { afterAll, beforeAll, describe, expect, it } from "@jest/globals"

import { createFileNamingRule } from "../../scripts/lint/file-naming-rule.mjs"
import { messageIdsOf } from "../helpers/lint/rule-linter.mjs"
import {
  removeSourceTree,
  writeSourceTree
} from "../helpers/lint/source-tree.mjs"

/** The directory of the crafted tree's sources, which the rule scans. */
const SourceSubpath = "src",
  /** The one source file on disk: it reports the directory without sources. */
  FirstFile = "src/audio/pcmUtils.ts",
  /** A module whose primary export is a class. */
  ClassSource = "export class FrameReader {}\n",
  /** A module of two utility functions. */
  UtilitiesSource =
    "export function toSamples(): void {}\nexport function toBytes(): void {}\n",
  /** A module of the tree that makes components: its function renders JSX. */
  FactoryFile = "src/views/frameViewFactory.tsx",
  /** The source of `FactoryFile`. */
  FactorySource =
    "export function createFrameView(name: string) {\n  return function FrameView() {\n    return <div>{name}</div>\n  }\n}\n",
  /** A module of one component. */
  ComponentSource =
    "export function FrameView(): ReactNode {\n  return <div />\n}\n",
  /** A component and the helper component only it uses. */
  ComponentWithHelperSource =
    'function FrameRow(): ReactNode {\n  return <span />\n}\n\nexport function FrameView(): ReactNode {\n  return <FrameRow />\n}\n\nexport const FrameViewLabelKey = "frame.label"\n',
  /** A module of two components. */
  TwoComponentsSource =
    "export function FrameView(): ReactNode {\n  return <div />\n}\n\nexport const FrameRow = forwardRef(() => <span />)\n",
  /** A module of two components made by the factory of `FactoryFile`. */
  FactoryComponentsSource =
    'import { createFrameView } from "./frameViewFactory.js"\n\nexport const FrameBox = createFrameView("FrameBox")\nexport const FrameCenterBox = createFrameView("FrameCenterBox")\n'

describe("fileNamingRule", () => {
  let rootDir = "",
    rule = null

  /** The message ids the rule reports for `code` as the file `file` of the tree. */
  function idsOf(file, code) {
    return messageIdsOf(rule, code, {
      filename: Path.join(rootDir, file),
      cwd: rootDir
    })
  }

  beforeAll(() => {
    rootDir = writeSourceTree(
      new Map([
        [FirstFile, UtilitiesSource],
        [FactoryFile, FactorySource],
        ["src/audio/Sample_Clips/clip.txt", "a recording"]
      ])
    )
    rule = createFileNamingRule({ rootDir, scanSubpaths: [SourceSubpath] })
  })

  afterAll(() => removeSourceTree(rootDir))

  it("accepts a PascalCase file that exports its name, a camelCase topic file, a barrel and a test", () => {
    expect([
      ...idsOf("src/frames/FrameReader.ts", ClassSource),
      ...idsOf("src/frames/frameUtils.ts", UtilitiesSource),
      ...idsOf("src/frames/FrameConstants.ts", "export const Size = 1\n"),
      ...idsOf("src/frames/index.ts", 'export * from "./FrameReader.js"\n'),
      ...idsOf("src/frames/frame-reader.test.ts", "export {}\n"),
      ...idsOf("src/bin/frame-tool.ts", "export {}\n"),
      ...idsOf("src/main/entry-main.ts", "export {}\n")
    ]).toEqual([])
  })

  it("accepts a kebab-case JavaScript file in dot-separated parts, a tool's dot-directory and a declaration file", () => {
    expect([
      ...idsOf("src/packaging/package-electron-app.mjs", "export {}\n"),
      ...idsOf("src/webpack/webpack.config.electron-main.mjs", "export {}\n"),
      ...idsOf("src/.storybook/main.mjs", "export {}\n"),
      ...idsOf("src/.pnpmfile.cjs", "module.exports = {}\n"),
      ...idsOf("src/frames/frameGlobals.d.ts", "export {}\n")
    ]).toEqual([])
  })

  it("reports a JavaScript file that is neither kebab-case nor camelCase, and a misnamed dot-directory", () => {
    expect(idsOf("src/frames/Frame_reader.mjs", "export {}\n")).toEqual([
      "nameCase"
    ])
    expect(idsOf("src/.Story_Book/main.mjs", "export {}\n")).toEqual([
      "directoryCase"
    ])
  })

  it("reports a directory that is not kebab-case, also one that holds no source file", () => {
    expect(idsOf("src/frameReaders/FrameReader.ts", ClassSource)).toEqual([
      "directoryCase"
    ])
    expect(idsOf(FirstFile, UtilitiesSource)).toEqual(["directoryCase"])
  })

  it("accepts the language tags under a locales directory", () => {
    expect(idsOf("src/locales/zh-CN/frameUtils.ts", UtilitiesSource)).toEqual(
      []
    )
  })

  it("reports a file name that does not follow its exports", () => {
    expect(idsOf("src/frames/FrameWriter.ts", ClassSource)).toEqual([
      "missingPrimaryExport"
    ])
    expect(idsOf("src/frames/frameReader.ts", ClassSource)).toEqual([
      "typeInCamelFile"
    ])
    expect(
      idsOf("src/frames/sleep.ts", "export function sleep(): void {}\n")
    ).toEqual(["oneFunctionFile"])
    expect(idsOf("src/frames/frame_reader.ts", ClassSource)).toEqual([
      "nameCase"
    ])
  })

  it("reports a base name whose acronyms do not share one case, and a capital run no one registered", () => {
    expect([
      ...idsOf("src/frames/IPCChannel.ts", "export class IPCChannel {}\n"),
      ...idsOf("src/frames/uiStateUtils.ts", UtilitiesSource),
      ...idsOf("src/frames/dataURLs.test.ts", "export {}\n"),
      ...idsOf(
        "src/frames/ipcChannel.ts",
        "export function toIPC(): void {}\nexport function fromIPC(): void {}\n"
      )
    ]).toEqual([])
    expect(
      idsOf("src/frames/IpcChannel.ts", "export class IpcChannel {}\n")
    ).toEqual(["acronymCase"])
    expect(idsOf("src/frames/pcmUrls.test.ts", "export {}\n")).toEqual([
      "acronymCase"
    ])
    expect(
      idsOf(
        "src/views/UiPanel.stories.tsx",
        `// file-name: Storybook finds the stories of a component by this name\n${TwoComponentsSource}`
      )
    ).toEqual(["acronymCase"])
    expect(idsOf("src/frames/sessionID.ts", UtilitiesSource)).toEqual([
      "acronymCase"
    ])
    expect(
      idsOf("src/frames/XYZReader.ts", "export class XYZReader {}\n")
    ).toEqual(["capitalRun"])
  })

  it("reads the type a camelCase file names in its one-case form", () => {
    expect(
      idsOf("src/frames/ipcChannel.ts", "export class IPCChannel {}\n")
    ).toEqual(["typeInCamelFile"])
  })

  it("reports generic, numbered and shared-logger names", () => {
    expect(idsOf("src/frames/helpers.ts", UtilitiesSource)).toEqual([
      "genericName"
    ])
    expect(idsOf("src/frames/frameUtils2.ts", UtilitiesSource)).toEqual([
      "genericName"
    ])
    expect(idsOf("src/frames/logger.ts", UtilitiesSource)).toEqual([
      "sharedLoggerFile"
    ])
  })

  it("accepts a shared-logger module name that carries a file-name reason", () => {
    expect(
      idsOf(
        "src/frames/Logger.ts",
        "// file-name: the logging library defines its own Logger class\nexport class Logger {}\n"
      )
    ).toEqual([])
    expect(idsOf("src/frames/Logger.ts", "export class Logger {}\n")).toEqual([
      "sharedLoggerFile"
    ])
  })

  it("accepts a TSX file named after the one component it exports, with helpers it keeps to itself", () => {
    expect([
      ...idsOf("src/views/FrameView.tsx", ComponentSource),
      ...idsOf("src/views/FrameView.tsx", ComponentWithHelperSource),
      ...idsOf(FactoryFile, FactorySource),
      ...idsOf(
        "src/views/FrameBox.tsx",
        'import { createFrameView } from "./frameViewFactory.js"\n\nexport const FrameBox = createFrameView("FrameBox")\n'
      ),
      ...idsOf("src/views/index.tsx", TwoComponentsSource),
      ...idsOf(
        "src/views/FrameView.stories.tsx",
        `// file-name: Storybook finds the stories of a component by this name\n${TwoComponentsSource}`
      ),
      ...idsOf("src/views/frameView.test.tsx", TwoComponentsSource)
    ]).toEqual([])
  })

  it("reports a TSX file that is not named after the component it exports", () => {
    expect(idsOf("src/views/frameViews.tsx", ComponentSource)).toEqual([
      "componentFile"
    ])
    expect(
      idsOf(
        "src/views/FramePanel.tsx",
        "export const FrameBox = styled(Box)({})\n"
      )
    ).toEqual(["componentFile"])
    expect(
      idsOf(
        "src/views/frameBoundary.tsx",
        "export class FrameBoundary extends Component {}\n"
      )
    ).toEqual(["componentFile"])
    expect(
      idsOf(
        "src/views/frameViews.tsx",
        `// file-name: the reference app names this module\n${ComponentSource}`
      )
    ).toEqual([])
  })

  it("reports a TSX file that exports more than one component, also ones a factory makes", () => {
    expect(idsOf("src/views/FrameView.tsx", TwoComponentsSource)).toEqual([
      "manyComponents"
    ])
    expect(idsOf("src/views/FrameBox.tsx", FactoryComponentsSource)).toEqual([
      "manyComponents"
    ])
    expect(
      idsOf(
        "src/views/frameViews.tsx",
        `${FactorySource}\nexport const FrameBox = createFrameView("FrameBox")\nexport const FrameRow = memo(FrameBox)\n`
      )
    ).toEqual(["manyComponents"])
  })

  it("accepts a name the file says it keeps, and reports the comment without a reason", () => {
    expect(
      idsOf(
        "src/frames/FrameWriter.ts",
        `// file-name: the layout of the reference app names this module\n${ClassSource}`
      )
    ).toEqual([])
    expect(
      idsOf("src/frames/FrameWriter.ts", `// file-name\n${ClassSource}`)
    ).toEqual(["exceptionWithoutReason"])
  })
})
