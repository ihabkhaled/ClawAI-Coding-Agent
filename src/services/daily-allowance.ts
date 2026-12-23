import { remainingToday, takeFromDay } from '../core/daily-allowance';

/** The part of VS Code's `Memento` this needs, so a test can hold the count in a map. */
export interface DailyAllowanceStore {
  get(key: string): unknown;
  update(key: string, value: unknown): PromiseLike<void>;
}

/**
 * A per-day cap on something that asks a model a question and so uses the
 * user's plan. The count is stored with the day it belongs to, survives a
 * reload, and is taken before the question leaves, so one that is stopped or
 * fails still counts.
 */
export class DailyAllowance {
  constructor(
    private readonly store: DailyAllowanceStore,
    private readonly key: string,
    private readonly limit: () => number,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Takes one use. False when today's allowance is already used up. */
  take(): boolean {
    const result = takeFromDay(this.store.get(this.key), this.now(), this.limit());
    if (result.allowed) void Promise.resolve(this.store.update(this.key, result.next));
    return result.allowed;
  }

  remaining(): number {
    return remainingToday(this.store.get(this.key), this.now(), this.limit());
  }
}
