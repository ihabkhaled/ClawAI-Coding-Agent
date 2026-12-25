/** The part of a VS Code memento the web-text marks need. */
export interface WebTextStore {
  get(key: string): unknown;
  update(key: string, value: unknown): PromiseLike<void>;
}
