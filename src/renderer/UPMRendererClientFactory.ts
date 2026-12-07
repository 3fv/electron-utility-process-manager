import { Deferred } from "@3fv/deferred"
import { ipcRenderer } from "electron"
import Tracer from "tracer"
import * as UPM from "../common/index.js"

/** Writes what the renderer receives. */
const log = Tracer.colorConsole({ level: "info" })

/** What the main process sends along with the port of a new client. */
export interface NewClientAnnouncement {
  /** The service the port is for. */
  serviceName: string
  /** The client the port is for. */
  clientId: string
}

/** Creates the clients of a renderer: each talks to a service through a port the main process hands over. */
export class UPMRendererClientFactory {
  /**
   * Ask the main process for a port to a service and create the client
   * that talks through it.
   *
   * @param serviceName the service to talk to
   * @param clientId identifies the client to the service
   */
  static async createClient<
    ReqMap extends UPM.MessageRequestMap = UPM.AnyRequestMap,
    MType extends UPM.MessageRequestNames<ReqMap> =
      UPM.MessageRequestNames<ReqMap>
  >(
    serviceName: string,
    clientId: string = "renderer"
  ): Promise<UPM.MessagePortClient<ReqMap, MType>> {
    const deferred = new Deferred<UPM.MessagePortClient<ReqMap, MType>>(),
      onNewClient = (
        ev: Electron.IpcRendererEvent,
        data: NewClientAnnouncement
      ) => {
        try {
          const { serviceName: portServiceName, clientId: portClientId } = data

          log.info(
            `Received new client & port for (service=${serviceName},portServiceName=${portServiceName},clientId=${clientId},portClientId=${portClientId})`
          )

          if (serviceName !== portServiceName || clientId !== portClientId) {
            return
          }

          log.info(`Matched client & service`)
          if (ev.ports.length !== 1) {
            deferred.reject(Error("A least 1 port must be transferred"))
            return
          }
          deferred.resolve(new UPM.MessagePortClient(clientId, ev.ports[0]))
        } catch (err) {
          log.error(`OnNewClient error`, err)
          deferred.reject(err)
        }
      }

    try {
      ipcRenderer.on(UPM.IPCChannel.UPM_SERVICE_NEW_CLIENT, onNewClient)
      ipcRenderer.send(
        UPM.IPCChannel.UPM_SERVICE_NEW_CLIENT,
        serviceName,
        clientId
      )

      return await deferred.promise
    } finally {
      ipcRenderer.off(UPM.IPCChannel.UPM_SERVICE_NEW_CLIENT, onNewClient)
    }
  }
}

/** The default export of the entry point: the renderer client factory. */
export default UPMRendererClientFactory
