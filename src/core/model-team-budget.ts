import type {
  ModelTeamLimits,
  ModelTeamReservation,
  ModelTeamStop,
  ModelTeamUsage,
} from './model-team.types';

/**
 * The ceilings of one review.
 *
 * Room is taken before a call starts and corrected when it ends, so two helpers
 * asked at the same moment cannot both spend the last of it. `reserve` does not
 * await anything, which is what makes that one step.
 */
export class ModelTeamBudget {
  private calls = 0;
  private spent = 0;
  private held = 0;
  private stop: ModelTeamStop | undefined;

  constructor(private readonly limits: ModelTeamLimits) {}

  get usage(): ModelTeamUsage {
    return { calls: this.calls, tokens: this.spent };
  }

  /** The ceiling that refused a call, when one did. */
  get stoppedBy(): ModelTeamStop | undefined {
    return this.stop;
  }

  /**
   * Room for one helper call, or nothing at the ceiling.
   *
   * `keepFree` is what the primary will need to judge the answers: findings
   * nobody can afford to judge are money spent on nothing.
   */
  reserveHelper(
    promptTokens: number,
    answerTokens: number,
    keepFree: number,
  ): ModelTeamReservation | undefined {
    if (this.calls >= this.limits.calls) {
      this.refuse('calls');
      return undefined;
    }
    const reservation = this.hold(promptTokens, answerTokens, keepFree);
    if (reservation !== undefined) this.calls += 1;
    return reservation;
  }

  /** Room for the primary's own judgement. It is not a helper call, but it costs tokens. */
  reservePrimary(promptTokens: number, answerTokens: number): ModelTeamReservation | undefined {
    return this.hold(promptTokens, answerTokens, 0);
  }

  /**
   * Replaces what was held with what was used, and returns that.
   *
   * With no answer the prompt still counts: the provider may have billed it, and
   * a ceiling that forgets failed calls is not a ceiling.
   */
  settle(reservation: ModelTeamReservation, answerTokens: number | undefined): number {
    const used = reservation.promptTokens + (answerTokens ?? 0);
    this.held -= reservation.tokens;
    this.spent += used;
    return used;
  }

  private hold(
    promptTokens: number,
    answerTokens: number,
    keepFree: number,
  ): ModelTeamReservation | undefined {
    const tokens = promptTokens + answerTokens;
    if (this.spent + this.held + tokens + keepFree > this.limits.tokens) {
      this.refuse('tokens');
      return undefined;
    }
    this.held += tokens;
    return { tokens, promptTokens };
  }

  private refuse(stop: ModelTeamStop): void {
    this.stop ??= stop;
  }
}
