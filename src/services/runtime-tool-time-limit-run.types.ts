/** What a call under a time limit came to: its output, or no answer in time. */
export type TimeLimitedRun<T> =
  { readonly expired: false; readonly output: T } | { readonly expired: true };
