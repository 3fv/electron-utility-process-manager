import Tracer from "tracer"
import type { AnyRequestMap } from "@3fv/electron-utility-process-manager"
import { runMainExample } from "../common/exampleMain"

/** Writes what the example does. */
const log = Tracer.colorConsole()

runMainExample<AnyRequestMap>({
  name: "simple",
  exercise: async client => {
    log.info(`Send request/response: ping`)

    const pongResult = await client.executeRequest("ping", "main")

    log.info(`Received pong response`, pongResult)
  }
})
