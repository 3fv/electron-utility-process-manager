import Tracer from "tracer"
import { runMainExample } from "../common/exampleMain"
import type { PingPongExampleService } from "../common/PingPongExampleService"

/** Writes what the example does. */
const log = Tracer.colorConsole()

runMainExample<PingPongExampleService>({
  name: "complex",
  exercise: async messageClient => {
    log.info(`Send request/response: ping`)

    const serviceClient = messageClient.getServiceClient(),
      msgPongResult = await messageClient.executeRequest("ping", "main"),
      servicePongResult = await serviceClient.ping("main")

    log.info(`msgPongResult=${msgPongResult}`)
    log.info(`servicePongResult=${servicePongResult}`)
  }
})
