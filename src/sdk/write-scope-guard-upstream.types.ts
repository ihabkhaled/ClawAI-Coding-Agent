/** The upstream our own push asked git to record for the branch it pushed. */
export interface ExpectedUpstream {
  readonly remote: string;
  readonly branch: string;
}

/** A push that reached the remote, and the upstream it recorded when it was asked to. */
export interface PushLanding {
  readonly upstream?: ExpectedUpstream;
}

/** A config file with one branch's upstream lines taken out. */
export interface ConfigWithoutUpstream {
  readonly rest: readonly string[];
  readonly taken: readonly string[];
}
