/** The requests the example service answers. */
export interface PingPongExampleService {
  /**
   * Answers with the text it was asked with.
   *
   * @param what the text to answer with
   */
  ping(what: string): Promise<string>
}
