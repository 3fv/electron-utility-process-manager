import Tracer from "tracer"
import { upmNodeProcess } from "@3fv/electron-utility-process-manager/node"
import type { PingPongExampleService } from "./PingPongExampleService"

/** Writes what the utility process receives. */
const log = Tracer.console()

upmNodeProcess.addEventHandler((clientId, _port, payload) => {
  log.info(`Received event from (${clientId})`, payload)
  return true
})

upmNodeProcess.addRequestHandler<PingPongExampleService, "ping">(
  "ping",
  async (_type, messageId, what) => {
    log.info(`Ping request received (${messageId})`, what)

    // PUSH AN EVENT TO EVERY CLIENT (THE MAIN PROCESS INCLUDED)
    upmNodeProcess.sendEvent({ pinged: what })
    return `pong: ${what}`
  }
)
