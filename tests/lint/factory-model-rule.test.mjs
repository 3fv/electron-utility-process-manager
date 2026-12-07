import { describe, expect, it } from "@jest/globals"

import { factoryModelRule } from "../../scripts/lint/factory-model-rule.mjs"
import { messageIdsOf } from "../helpers/lint/rule-linter.mjs"

describe("factoryModelRule", () => {
  it("accepts an async factory with a private constructor, and a class without a factory", () => {
    expect(
      messageIdsOf(
        factoryModelRule,
        `
export class Store {
  static async create(file: string): Promise<Store> {
    return new Store(await Promise.resolve(file))
  }
  private constructor(readonly file: string) {}
}
export class Point {
  constructor(readonly x: number) {}
}
`
      )
    ).toEqual([])
  })

  it("reports a factory beside a constructor callers can reach", () => {
    expect(
      messageIdsOf(
        factoryModelRule,
        `
export class Store {
  static async create(file: string): Promise<Store> {
    return new Store(await Promise.resolve(file))
  }
  constructor(readonly file: string) {}
}
`
      )
    ).toEqual(["openConstructor"])
  })

  it("reports a factory that only forwards its parameters to new", () => {
    expect(
      messageIdsOf(
        factoryModelRule,
        `
export class Store {
  static create(file: string, ...flags: string[]): Store {
    return new Store(file, ...flags)
  }
  private constructor(readonly file: string, ...flags: string[]) {}
}
`
      )
    ).toEqual(["forwardingFactory"])
  })

  it("accepts a factory that says why it stays, and reports the comment without a reason", () => {
    expect(
      messageIdsOf(
        factoryModelRule,
        `
export class Store {
  // factory: the seam tests replace with jest.spyOn(Store, "create")
  static create(file: string): Store {
    return new Store(file)
  }
  private constructor(readonly file: string) {}
}
export class Cache {
  // factory
  static create(): Cache {
    return new Cache()
  }
  private constructor() {}
}
`
      )
    ).toEqual(["exceptionWithoutReason"])
  })
})
