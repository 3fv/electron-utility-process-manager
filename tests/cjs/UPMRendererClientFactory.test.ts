import { afterEach, describe, expect, it, jest } from "@jest/globals"
import type { ElectronFake } from "../helpers/ElectronFake"
import { FakePort } from "../helpers/FakePort"

/** The fake `electron` module the module under test is loaded against. */
const mockElectron: ElectronFake =
  require("../helpers/ElectronFake").createElectronFake()

// swc does not hoist `jest.mock`, so the mock is registered before the
// modules under test are required
jest.mock("electron", () => mockElectron.module)

/** The shared part of the package. */
const upm = require("@3fv/electron-utility-process-manager"),
  /** The renderer part of the package. */
  renderer = require("@3fv/electron-utility-process-manager/renderer")

afterEach(() => {
  mockElectron.ipcSent.splice(0)
})

describe("UPMRendererClientFactory", () => {
  it("asks the main process for a port and creates the client that talks through it", async () => {
    const pending = renderer.UPMRendererClientFactory.createClient("svc"),
      port = new FakePort()

    mockElectron.ipcRenderer.emit(
      upm.IPCChannel.UPM_SERVICE_NEW_CLIENT,
      { ports: [port] },
      { serviceName: "other", clientId: "renderer" }
    )
    mockElectron.ipcRenderer.emit(
      upm.IPCChannel.UPM_SERVICE_NEW_CLIENT,
      { ports: [port] },
      { serviceName: "svc", clientId: "someone-else" }
    )
    mockElectron.ipcRenderer.emit(
      upm.IPCChannel.UPM_SERVICE_NEW_CLIENT,
      { ports: [port] },
      { serviceName: "svc", clientId: "renderer" }
    )
    const client = await pending

    expect(client).toBeInstanceOf(upm.MessagePortClient)
    expect(client.clientId).toBe("renderer")
    expect(mockElectron.ipcSent).toEqual([
      [upm.IPCChannel.UPM_SERVICE_NEW_CLIENT, "svc", "renderer"]
    ])
    expect(
      mockElectron.ipcRenderer.listenerCount(
        upm.IPCChannel.UPM_SERVICE_NEW_CLIENT
      )
    ).toBe(0)
  })

  it("creates the client under the given id", async () => {
    const pending = renderer.UPMRendererClientFactory.createClient(
      "svc",
      "panel"
    )

    mockElectron.ipcRenderer.emit(
      upm.IPCChannel.UPM_SERVICE_NEW_CLIENT,
      { ports: [new FakePort()] },
      { serviceName: "svc", clientId: "panel" }
    )

    expect((await pending).clientId).toBe("panel")
  })

  it("fails when the main process transfers no port or several", async () => {
    const none = renderer.UPMRendererClientFactory.createClient("svc")

    mockElectron.ipcRenderer.emit(
      upm.IPCChannel.UPM_SERVICE_NEW_CLIENT,
      { ports: [] },
      { serviceName: "svc", clientId: "renderer" }
    )

    await expect(none).rejects.toThrow("A least 1 port must be transferred")
  })

  it("fails when the port is no port", async () => {
    const pending = renderer.UPMRendererClientFactory.createClient("svc")

    mockElectron.ipcRenderer.emit(
      upm.IPCChannel.UPM_SERVICE_NEW_CLIENT,
      { ports: [null] },
      { serviceName: "svc", clientId: "renderer" }
    )

    await expect(pending).rejects.toThrow("Invalid port")
  })
})
