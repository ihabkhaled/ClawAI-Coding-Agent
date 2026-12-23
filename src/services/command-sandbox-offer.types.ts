/** Everything the offer touches, so it can be tested without an editor. */
export interface CommandSandboxOfferPorts {
  readonly memory: {
    readonly get: (key: string) => unknown;
    readonly update: (key: string, value: string) => PromiseLike<void>;
  };
  readonly platform: NodeJS.Platform;
  readonly trusted: () => boolean;
  /** Whether the user set the mode themselves, to any value. */
  readonly modeChosen: () => boolean;
  /** Whether this machine's own sandbox really runs a command. */
  readonly works: () => Promise<boolean>;
  /** Asks the person; true only when they said yes. */
  readonly ask: () => PromiseLike<boolean>;
  readonly turnOn: () => PromiseLike<void>;
}
