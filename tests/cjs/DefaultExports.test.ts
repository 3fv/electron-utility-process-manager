import { describe, expect, it, jest } from "@jest/globals"
import type { ElectronFake } from "../helpers/ElectronFake"

/** The fake `electron` module the entry points are loaded against. */
const mockElectron: ElectronFake =
  require("../helpers/ElectronFake").createElectronFake()

// swc does not hoist `jest.mock`, so the mock is registered before the
// modules under test are required
jest.mock("electron", () => mockElectron.module)

Object.defineProperty(process, "parentPort", {
  value: Object.assign(new (require("node:events").EventEmitter)(), {
    postMessage() {}
  }),
  configurable: true
})

describe("default exports of the CommonJS build", () => {
  it("defaults the package root to the UPM namespace", () => {
    const upm = require("@3fv/electron-utility-process-manager")

    expect(upm.default).toBe(upm.UPM)
  })

  it("defaults ./node to the node process singleton", () => {
    const node = require("@3fv/electron-utility-process-manager/node")

    expect(node.default).toBe(node.upmNodeProcess)
  })

  it("defaults ./renderer to the renderer client factory", () => {
    const renderer = require("@3fv/electron-utility-process-manager/renderer")

    expect(renderer.default).toBe(renderer.UPMRendererClientFactory)
  })
})
