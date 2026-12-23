import type { GoalSpendReading } from '../core/goal-spend.types';

export interface SpendGuardOptions {
  readonly limitMicroUsd: number;
  /** What the account has used, now. */
  readonly read: () => Promise<GoalSpendReading>;
  readonly intervalMs?: number | undefined;
}

export interface SpendGuard {
  /** Takes the first reading. Rejects when the account cannot be read. */
  readonly begin: () => Promise<void>;
  /** Reads again and again until the returned function is called; `onTrip` runs once at most. */
  readonly watch: (onTrip: () => void) => () => void;
  /** Why the guard stopped the work, once it has. */
  readonly tripped: () => string | undefined;
}
