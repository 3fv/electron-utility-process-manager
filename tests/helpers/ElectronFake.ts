import { EventEmitter } from "node:events"
import type { AnyData } from "@3fv/electron-utility-process-manager"
import { FakePort } from "./FakePort"
import { FakeUtilityProcess } from "./FakeUtilityProcess"

/** A switch a test turns on to make the next call of the fake fail. */
export interface FailureFlag {
  /** Whether the next call fails. */
  value: boolean
}

/** What a test reads of the fake `electron` module. */

export interface ElectronFake {
  /** The fake `electron` module. */
  module: AnyData
  /** The utility processes `utilityProcess.fork` created. */
  processes: FakeUtilityProcess[]
  /** The options each `utilityProcess.fork` call got. */
  forkOptions: AnyData[]
  /** The handlers `ipcMain.on` registered, by channel. */
  ipcHandlers: Map<string, (...args: AnyData[]) => void>
  /** The channels the fake `ipcRenderer` listens on. */
  ipcRenderer: EventEmitter
  /** What the fake `ipcRenderer` sent: the channel and the arguments. */
  ipcSent: AnyData[][]
  /** Whether the spawn of the next forked process is an exit with code 1. */
  failNextSpawn: FailureFlag
  /** Whether `utilityProcess.fork` throws. */
  failFork: FailureFlag
}

/** Creates the fake `electron` module and the state a test reads. */
export function createElectronFake(): ElectronFake {
  const processes = Array<FakeUtilityProcess>(),
    forkOptions = Array<AnyData>(),
    ipcHandlers = new Map<string, (...args: AnyData[]) => void>(),
    ipcRenderer = new EventEmitter(),
    ipcSent = Array<AnyData[]>(),
    failNextSpawn: FailureFlag = { value: false },
    failFork: FailureFlag = { value: false },
    module = {
      app: { name: "test-app" },
      ipcMain: {
        on: (channel: string, handler: (...args: AnyData[]) => void) => {
          ipcHandlers.set(channel, handler)
        }
      },
      ipcRenderer: {
        on: (channel: string, handler: (...args: AnyData[]) => void) =>
          ipcRenderer.on(channel, handler),
        off: (channel: string, handler: (...args: AnyData[]) => void) =>
          ipcRenderer.off(channel, handler),
        send: (...args: AnyData[]) => {
          ipcSent.push(args)
        }
      },
      utilityProcess: {
        fork: (_entryFile: string, _args: string[], options: AnyData) => {
          if (failFork.value) {
            throw new Error("fork failed")
          }
          const child = new FakeUtilityProcess()
          processes.push(child)
          forkOptions.push(options)
          setImmediate(() => {
            if (failNextSpawn.value) {
              failNextSpawn.value = false
              child.emit("exit", 1)
              return
            }
            child.emit("spawn")
          })
          return child
        }
      },
      MessageChannelMain: class {
        /** The port kept by the main process. */
        readonly port1 = new FakePort()

        /** The port handed to the client. */
        readonly port2 = new FakePort()
      }
    }

  return {
    module,
    processes,
    forkOptions,
    ipcHandlers,
    ipcRenderer,
    ipcSent,
    failNextSpawn,
    failFork
  }
}
