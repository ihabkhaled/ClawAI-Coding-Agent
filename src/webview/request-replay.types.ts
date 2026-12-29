/** The one thing a replay needs of a webview. */
export interface ReplayTarget {
  postMessage(message: unknown): PromiseLike<boolean>;
}
