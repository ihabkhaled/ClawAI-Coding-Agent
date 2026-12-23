/** What the account reports as used, at one moment. */
export interface GoalSpendReading {
  /** Weighted tokens used this month: one weighted token is one micro-USD. */
  readonly tokens: { readonly used: number; readonly periodKey: string };
  /** The connector credit, when the server has a wallet for this account. */
  readonly wallet?: {
    readonly grantMicroUsd: number;
    readonly purchasedMicroUsd: number;
    readonly periodKey: string;
  };
}

/** One figure that rises as money is spent. */
export interface GoalSpendCounter {
  readonly base: number;
  readonly carried: number;
  readonly last: number;
  readonly periodKey: string;
}

export interface GoalSpendMeter {
  readonly tokens: GoalSpendCounter;
  readonly wallet?: { readonly grant: GoalSpendCounter; readonly purchased: GoalSpendCounter };
}
