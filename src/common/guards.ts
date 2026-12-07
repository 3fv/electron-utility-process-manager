import type { UtilityProcess } from "electron"
import { isDefined, isFunction } from "@3fv/guard"
import type { Port } from "./types.js"

/**
 * Whether the port is a `MessagePortMain`: it has `close`.
 *
 * @param port the port to check
 */
export function isMessagePort(port: Port): port is Electron.MessagePortMain {
  return isFunction(port?.["close"])
}

/**
 * Whether the port is an `UtilityProcess`: it is no `MessagePortMain`.
 *
 * @param port the port to check
 */
export function isUtilityProcess(port: Port): port is UtilityProcess {
  return isDefined(port) && !isMessagePort(port)
}
