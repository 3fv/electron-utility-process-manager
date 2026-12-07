import Tracer from "tracer"
import type { AnyRequestMap } from "@3fv/electron-utility-process-manager"
import { runRendererExample } from "../common/exampleRenderer"

/** Writes what the example does. */
const log = Tracer.colorConsole()

void runRendererExample<AnyRequestMap>("simple", async client => {
  const result = await client.executeRequest("ping", process.type)

  log.info(`Result: ${result}`)
})
