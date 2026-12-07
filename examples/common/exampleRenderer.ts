import { ipcRenderer } from "electron"
import {
  type MessagePortClient,
  type MessageRequestMap
} from "@3fv/electron-utility-process-manager"
import { UPMRendererClientFactory } from "@3fv/electron-utility-process-manager/renderer"
import Tracer from "tracer"
import { RendererDoneChannel } from "./exampleChannels"

/** Writes what the renderer receives. */
const log = Tracer.colorConsole()

/**
 * Create the client of a service, let the example use it and tell the main
 * process that the renderer is done.
 *
 * @param name the name of the example and of its service
 * @param exercise sends the requests the example makes
 */
export async function runRendererExample<ReqMap extends MessageRequestMap>(
  name: string,
  exercise: (client: MessagePortClient<ReqMap>) => Promise<void>
): Promise<void> {
  document.querySelector("#root").innerHTML = `${name}-renderer-example`

  try {
    const client = await UPMRendererClientFactory.createClient<ReqMap>(
      name,
      `${process.type}-01`
    )

    client.addEventHandler(data =>
      log.info("Event pushed by the service to the renderer", data)
    )
    await exercise(client)
    ipcRenderer.send(RendererDoneChannel)
  } catch (err) {
    log.error(`renderer error: ${err.message}`, err)
  }
}
