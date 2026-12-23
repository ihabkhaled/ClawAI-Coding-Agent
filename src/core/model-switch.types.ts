/** What one account has the model picker set to: a model key, or a routing mode such as AUTO. */
export interface ModelChoice {
  readonly accountId: string | undefined;
  readonly label: string;
}
