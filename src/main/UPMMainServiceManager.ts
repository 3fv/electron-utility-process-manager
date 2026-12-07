import { ipcMain } from "electron"
import { assert, isString } from "@3fv/guard"
import Tracer from "tracer"
import * as UPM from "../common/index.js"
import { UPMMainService } from "./UPMMainService.js"

/** Writes what the manager does. */
const log = Tracer.colorConsole({ level: "info" })

/** Creates the services (`utilityProcess`es) of the main process and hands their ports to clients. */
export class UPMMainServiceManager {
  /** The services, by name. */
  private services_ = new Map<string, UPMMainService>()

  /**
   * A renderer asked for a port to a service.
   *
   * @param ev the event of the request
   * @param serviceName the service the client talks to
   * @param clientId identifies the client to the service
   */
  private onNewClient(
    ev: Electron.IpcMainEvent,
    serviceName: string,
    clientId: string
  ): void {
    const { sender } = ev
    if (!sender) {
      log.error(`sender is invalid on new client ipc message`, ev)
      return
    }

    const proc = this.getService(serviceName)
    if (!proc) {
      log.error(`no proc found for ${serviceName}`, ev)
      return
    }
    try {
      const clientPort = proc.createMessageChannel(clientId)
      log.info(
        `Received client port for proc (id=${serviceName},clientId=${clientId})`
      )
      sender.postMessage(
        UPM.IPCChannel.UPM_SERVICE_NEW_CLIENT,
        { serviceName, clientId },
        [clientPort]
      )
    } catch (err) {
      log.error(`failed to register new client`, err)
    }
  }

  /**
   * Create the port a client in the main process talks through.
   *
   * @param serviceOrName the service, or its name
   * @param clientId identifies the client to the service
   */
  createMainChannel<
    Args extends UPM.MessageRequestMap = UPM.AnyRequestMap,
    MType extends UPM.MessageRequestNames<Args> = UPM.MessageRequestNames<Args>
  >(
    serviceOrName: string | UPMMainService<Args, MType>,
    clientId: string
  ): UPM.Port {
    try {
      const service = isString(serviceOrName)
          ? this.getService<Args, MType>(serviceOrName)
          : serviceOrName,
        clientPort = service.createMessageChannel(clientId)
      log.info(
        `Received client port for proc (id=${service.serviceName},clientId=${clientId})`
      )
      return clientPort
    } catch (err) {
      log.error(`failed to register new client`, err)
      throw err
    }
  }

  /**
   * Create a client in the main process.
   *
   * @param serviceName the service the client talks to
   * @param clientId identifies the client to the service
   */
  createMainClient<
    ReqMap extends UPM.MessageRequestMap = UPM.AnyRequestMap,
    MType extends UPM.MessageRequestNames<ReqMap> =
      UPM.MessageRequestNames<ReqMap>
  >(
    serviceName: string,
    clientId: string
  ): UPM.MessagePortClient<ReqMap, MType> {
    const service = this.getService<ReqMap, MType>(serviceName)
    assert(!!service, `no proc found for ${serviceName}`)

    try {
      return service.createMainClient(clientId)
    } catch (err) {
      log.error(`failed to register new client`, err)
      throw err
    }
  }

  /** Destroy all services. */
  private async destroy(): Promise<void> {
    for (const serviceName of [...this.services_.keys()]) {
      await this.destroyService(serviceName)
    }
  }

  /**
   * Get the service for a given name.
   *
   * @param serviceName the name of the service
   */
  getService<
    ReqMap extends UPM.MessageRequestMap,
    Type extends UPM.MessageRequestNames<ReqMap> =
      UPM.MessageRequestNames<ReqMap>
  >(serviceName: string): UPMMainService<ReqMap, Type> {
    return this.services_.get(serviceName) ?? null
  }

  /**
   * Create a utility process/service.
   *
   * @param serviceName the name of the service
   * @param entryFile the module the `utilityProcess` runs
   * @param options how the service is created
   */
  async createService<
    ReqMap extends UPM.MessageRequestMap,
    Type extends UPM.MessageRequestNames<ReqMap> =
      UPM.MessageRequestNames<ReqMap>
  >(
    serviceName: string,
    entryFile: string,
    options: UPM.CreateServiceOptions = {}
  ): Promise<UPMMainService<ReqMap, Type>> {
    assert(
      !this.services_.has(serviceName),
      `utility process with id (${serviceName}) is already registered`
    )
    const proc = new UPMMainService<ReqMap, Type>(serviceName, entryFile, {
      ...options,
      serviceName: options.serviceName ?? serviceName
    })

    this.services_.set(serviceName, proc)

    try {
      await proc.whenReady()
      return proc
    } catch (err) {
      await this.destroyService(serviceName)
      throw err
    }
  }

  /**
   * Destroy a specific service.
   *
   * @param serviceName the name of the service
   */
  async destroyService(serviceName: string): Promise<void> {
    if (!this.services_.has(serviceName)) {
      return
    }

    const proc = this.services_.get(serviceName)
    this.services_.delete(serviceName)
    await proc.stop()
  }

  /** Async dispose symbol. */
  async [Symbol.asyncDispose](): Promise<void> {
    await this.destroy()
  }

  /** Listens to the requests of the renderers. */
  private constructor() {
    ipcMain.on(
      UPM.IPCChannel.UPM_SERVICE_NEW_CLIENT,
      this.onNewClient.bind(this)
    )
  }

  // jscpd:ignore-start: each class holds its own private static instance, which a shared helper cannot reach
  /** The one manager of this process. */
  private static sInstance_: UPMMainServiceManager = null

  /** Get the singleton instance. */
  static get(): UPMMainServiceManager {
    if (!this.sInstance_) {
      this.sInstance_ = new UPMMainServiceManager()
    }

    return this.sInstance_
  }
  // jscpd:ignore-end
}

/** The one manager of this process. */
export const upmMainServiceManager = UPMMainServiceManager.get()
