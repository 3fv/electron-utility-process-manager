import { describe, expect, it } from "@jest/globals"
import {
  isMessagePort,
  isUtilityProcess,
  type Port
} from "@3fv/electron-utility-process-manager"
import { FakePort } from "./helpers/FakePort"
import { FakeUtilityProcess } from "./helpers/FakeUtilityProcess"

describe("port guards", () => {
  it("takes a port with close for a message port", () => {
    const port = new FakePort().asPort()

    expect(isMessagePort(port)).toBe(true)
    expect(isUtilityProcess(port)).toBe(false)
  })

  it("takes a port without close for a utility process", () => {
    const port = new FakeUtilityProcess().asPort()

    expect(isMessagePort(port)).toBe(false)
    expect(isUtilityProcess(port)).toBe(true)
  })

  it("takes no value for a port", () => {
    const missing: Port = null

    expect(isMessagePort(missing)).toBe(false)
    expect(isUtilityProcess(missing)).toBe(false)
  })
})
