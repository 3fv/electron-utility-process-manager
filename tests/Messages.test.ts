import { describe, expect, it } from "@jest/globals"
import {
  createCreateServiceDefaultOptions,
  createErrorResponseEnvelope,
  createEventEnvelope,
  createRequestEnvelope,
  createResponseEnvelope,
  createServiceEnvelope,
  Defaults,
  IPCChannel,
  MessageKind,
  toPayload
} from "@3fv/electron-utility-process-manager"

describe("wire names", () => {
  it("keeps the names every process shares", () => {
    expect(Object.values(MessageKind)).toEqual(["EVENT", "REQUEST", "RESPONSE"])
    expect(Object.values(IPCChannel)).toEqual([
      "UPM_SERVICE_MESSAGE",
      "UPM_SERVICE_NEW_CLIENT"
    ])
  })

  it("waits two minutes for a response", () => {
    expect(Defaults.RequestTimeout).toBe(120_000)
  })
})

describe("service options", () => {
  it("starts a service without inspection", () => {
    expect(createCreateServiceDefaultOptions("svc")).toEqual({
      serviceName: "svc",
      inspect: false
    })
  })
})

describe("envelopes", () => {
  it("wraps a message in the service channel", () => {
    expect(createServiceEnvelope({ messageId: 1 })).toEqual({
      channel: IPCChannel.UPM_SERVICE_MESSAGE,
      payload: { messageId: 1 }
    })
  })

  it("builds an event", () => {
    expect(createEventEnvelope(3, "data")).toEqual({
      channel: IPCChannel.UPM_SERVICE_MESSAGE,
      payload: { messageId: 3, eventData: "data", kind: MessageKind.EVENT }
    })
  })

  it("builds a request", () => {
    expect(createRequestEnvelope("ping", 4, ["a"])).toEqual({
      channel: IPCChannel.UPM_SERVICE_MESSAGE,
      payload: {
        type: "ping",
        messageId: 4,
        args: ["a"],
        kind: MessageKind.REQUEST
      }
    })
  })

  it("builds a response", () => {
    expect(createResponseEnvelope("ping", 4, "pong")).toEqual({
      channel: IPCChannel.UPM_SERVICE_MESSAGE,
      payload: {
        type: "ping",
        messageId: 4,
        result: "pong",
        kind: MessageKind.RESPONSE
      }
    })
  })

  it("builds the response of a failed request", () => {
    const { payload } = createErrorResponseEnvelope(
      "ping",
      4,
      new Error("boom")
    )

    expect(payload).toMatchObject({
      type: "ping",
      messageId: 4,
      kind: MessageKind.RESPONSE,
      result: null,
      error: "boom",
      errorDetail: { message: "boom", name: "Error" }
    })
  })

  it("reads the message of an envelope or of a bare message", () => {
    const payload = { type: "ping", messageId: 5, kind: MessageKind.EVENT }

    expect(toPayload(createServiceEnvelope(payload))).toBe(payload)
    expect(toPayload(payload)).toBe(payload)
  })
})
