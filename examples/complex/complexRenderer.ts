import Tracer from "tracer"
import { runRendererExample } from "../common/exampleRenderer"
import type { PingPongExampleService } from "../common/PingPongExampleService"

/** Writes what the example does. */
const log = Tracer.colorConsole()

void runRendererExample<PingPongExampleService>(
  "complex",
  async messageClient => {
    const serviceClient = messageClient.getServiceClient(),
      messageResult = await messageClient.executeRequest("ping", process.type),
      serviceResult = await serviceClient.ping(process.type)

    log.info(`messageResult=${messageResult}`)
    log.info(`serviceResult=${serviceResult}`)
  }
)
