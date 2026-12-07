import { describe, expect, it, jest } from "@jest/globals"
import type { AnyData } from "@3fv/electron-utility-process-manager"
import { EventEmitter } from "node:events"
import { createElectronFake } from "./helpers/ElectronFake"

/**
 * The default export of an entry point. Jest resolves a package entry to its
 * CommonJS build and then hands `module.exports` over as `default`, so the
 * default export of the entry point is one level down there.
 *
 * @param entry the imported entry point
 * @returns the default export of the entry point
 */
function defaultOf(entry: AnyData): AnyData {
  return entry.default?.default ?? entry.default
}

describe("default exports of the ES module build", () => {
  it("defaults each entry point to its primary export", async () => {
    const electron = createElectronFake()
    jest.unstable_mockModule("electron", () => electron.module)
    Object.defineProperty(process, "parentPort", {
      value: Object.assign(new EventEmitter(), { postMessage() {} }),
      configurable: true
    })

    // deferred-import: the modules read `process.parentPort` and `electron` on load, so they load after the fakes are in place
    const root = await import("@3fv/electron-utility-process-manager"),
      // deferred-import: see above
      node = await import("@3fv/electron-utility-process-manager/node"),
      // deferred-import: see above
      renderer = await import("@3fv/electron-utility-process-manager/renderer")

    expect(defaultOf(root)).toBe(root.UPM)
    expect(defaultOf(node)).toBe(node.upmNodeProcess)
    expect(defaultOf(renderer)).toBe(renderer.UPMRendererClientFactory)
  })
})
