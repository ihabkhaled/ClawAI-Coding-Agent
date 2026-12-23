import {
  helperFindingIdentity,
  parseHelperAnswer,
  parsePrimaryDecisions,
} from '../core/model-team-answers';
import { decisionPrompt, helperPrompt, scrubTeamText } from '../core/model-team-brief';
import { ModelTeamBudget } from '../core/model-team-budget';
import {
  MODEL_TEAM_ANSWER_TOKENS,
  MODEL_TEAM_DECISION_TITLE,
  MODEL_TEAM_FINDINGS_PER_ANSWER,
  MODEL_TEAM_TITLE,
} from '../core/model-team.constants';
import { estimateTokens } from '../core/token-telemetry';

import type {
  HelperFinding,
  HelperReceipt,
  ModelTeamHelper,
  ModelTeamReport,
  ModelTeamStop,
  TeamFinding,
} from '../core/model-team.types';
import type { ModelTeamReviewInput, ModelTeamServicePorts } from './model-team-service.types';

/** The longest failure text kept; it comes from a server. */
const FAILURE_CHARS = 300;
/** What a round of findings can add to the prompt the primary judges. */
const FINDINGS_TOKENS = MODEL_TEAM_FINDINGS_PER_ANSWER * 400;

function tokensOf(text: string): number {
  return estimateTokens(text).total;
}

/** A receipt's counts after one more call to its helper. */
function tallied(
  before: HelperReceipt | undefined,
  used: number,
  parsed: NonNullable<ReturnType<typeof parseHelperAnswer>> | undefined,
): Pick<HelperReceipt, 'calls' | 'tokens' | 'findings' | 'rejected'> {
  const base = before ?? { calls: 0, tokens: 0, findings: 0, rejected: 0 };
  return {
    calls: base.calls + 1,
    tokens: base.tokens + used,
    findings: base.findings + (parsed?.findings.length ?? 0),
    rejected: base.rejected + (parsed?.rejected ?? 0),
  };
}

/**
 * One review: helpers look on their own, the primary decides, at most one more
 * exchange. It ends with a report whatever a helper does, because the run it
 * reviews is already finished and must not be failed by its reviewers.
 */
class ModelTeamReview {
  private readonly budget: ModelTeamBudget;
  private readonly receipts = new Map<string, HelperReceipt>();
  private readonly seen = new Set<string>();
  private readonly findings: TeamFinding[] = [];
  private readonly deadline: AbortSignal;
  private readonly signal: AbortSignal;
  private rounds = 0;

  constructor(
    private readonly ports: ModelTeamServicePorts,
    private readonly input: ModelTeamReviewInput,
  ) {
    this.budget = new ModelTeamBudget(input.limits);
    this.deadline = AbortSignal.timeout(input.limits.seconds * 1_000);
    this.signal = AbortSignal.any([input.signal, this.deadline]);
    for (const helper of input.helpers) {
      this.receipts.set(helper.key, { ...helper, calls: 0, tokens: 0, findings: 0, rejected: 0 });
    }
  }

  async run(helpers: readonly ModelTeamHelper[]): Promise<ModelTeamReport> {
    while (this.rounds < this.input.limits.rounds && !this.signal.aborted) {
      const raised = await this.round(helpers);
      if (raised.length === 0) break;
      this.findings.push(...(await this.decide(raised)));
      if (this.budget.stoppedBy !== undefined) break;
    }
    return this.report();
  }

  note(helper: ModelTeamHelper, patch: Partial<HelperReceipt>): void {
    const receipt = this.receipts.get(helper.key);
    if (receipt !== undefined) this.receipts.set(helper.key, { ...receipt, ...patch });
  }

  /** All helpers at once, each unaware of the others in this round. */
  private async round(helpers: readonly ModelTeamHelper[]): Promise<TeamFinding[]> {
    const prompt = helperPrompt(this.input.brief, this.findings);
    const callsBefore = this.budget.usage.calls;
    this.rounds += 1;
    const answers = await Promise.all(helpers.map((helper) => this.consult(helper, prompt)));
    // A round in which nobody could be asked did not take place.
    if (this.budget.usage.calls === callsBefore) this.rounds -= 1;
    const raised: TeamFinding[] = [];
    for (const { helper, found } of answers) {
      for (const finding of found) {
        const identity = helperFindingIdentity(finding);
        if (this.seen.has(identity)) continue;
        this.seen.add(identity);
        raised.push({
          ...finding,
          id: `F${String(this.findings.length + raised.length + 1)}`,
          helper: helper.displayName,
          round: this.rounds,
          decision: 'deferred',
          reason: '',
        });
      }
    }
    return raised;
  }

  private async consult(
    helper: ModelTeamHelper,
    prompt: string,
  ): Promise<{ helper: ModelTeamHelper; found: readonly HelperFinding[] }> {
    const promptTokens = tokensOf(prompt);
    const reservation = this.budget.reserveHelper(
      promptTokens,
      MODEL_TEAM_ANSWER_TOKENS,
      promptTokens + FINDINGS_TOKENS + MODEL_TEAM_ANSWER_TOKENS,
    );
    if (reservation === undefined) return { helper, found: [] };
    const { answer, failure: askFailure } = await this.askHelper(helper, prompt);
    const used = this.budget.settle(
      reservation,
      answer === undefined ? undefined : tokensOf(answer),
    );
    const parsed =
      answer === undefined ? undefined : parseHelperAnswer(answer, this.input.brief.changedPaths);
    const unreadable = answer !== undefined && parsed === undefined;
    const failure = unreadable ? this.ports.unreadableAnswer() : askFailure;
    this.note(helper, {
      ...tallied(this.receipts.get(helper.key), used, parsed),
      ...(failure === undefined ? {} : { failure }),
    });
    return { helper, found: parsed?.findings ?? [] };
  }

  /** One question to one helper; a failure is text for the receipt, never a throw. */
  private async askHelper(
    helper: ModelTeamHelper,
    prompt: string,
  ): Promise<{ answer: string | undefined; failure: string | undefined }> {
    try {
      const answer = await this.ports.models.ask(
        { title: MODEL_TEAM_TITLE, prompt, modelKey: helper.key },
        this.signal,
      );
      return { answer, failure: undefined };
    } catch (error: unknown) {
      return {
        answer: undefined,
        failure: this.signal.aborted ? undefined : this.failureText(error),
      };
    }
  }

  /** The primary answers for each finding; what it did not answer stays deferred. */
  private async decide(raised: readonly TeamFinding[]): Promise<TeamFinding[]> {
    const prompt = decisionPrompt(this.input.brief, raised);
    const reservation = this.budget.reservePrimary(tokensOf(prompt), MODEL_TEAM_ANSWER_TOKENS);
    if (reservation === undefined) {
      return raised.map((finding) => ({ ...finding, deferral: 'budget' as const }));
    }
    let answer: string | undefined;
    try {
      answer = await this.ports.models.ask(
        { title: MODEL_TEAM_DECISION_TITLE, prompt },
        this.signal,
      );
    } catch {
      // Nothing is lost: the findings stay in the log, marked as not decided.
      answer = undefined;
    }
    this.budget.settle(reservation, answer === undefined ? undefined : tokensOf(answer));
    const decisions = parsePrimaryDecisions(answer ?? '');
    return raised.map((finding) => {
      const decision = decisions.get(finding.id);
      return decision === undefined
        ? { ...finding, deferral: 'no-answer' as const }
        : { ...finding, ...decision };
    });
  }

  private failureText(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    return scrubTeamText(message).slice(0, FAILURE_CHARS);
  }

  private stoppedBy(): ModelTeamStop | undefined {
    if (this.input.signal.aborted) return 'user';
    if (this.deadline.aborted) return 'time';
    return this.budget.stoppedBy;
  }

  private report(): ModelTeamReport {
    const { brief, limits, primary } = this.input;
    const stoppedBy = this.stoppedBy();
    return {
      finishedAt: this.ports.now().toISOString(),
      task: brief.task,
      primary,
      helpers: [...this.receipts.values()],
      findings: this.findings,
      usage: this.budget.usage,
      limits,
      rounds: this.rounds,
      changedFiles: brief.changedPaths.length,
      omittedFiles: brief.omittedFiles,
      truncated: brief.truncated,
      ...(stoppedBy === undefined ? {} : { stoppedBy }),
    };
  }
}

/**
 * Reviews one change with the helpers the user chose.
 *
 * Consent is settled for every helper first, one at a time, so no question to
 * the user is open while content is already on its way to another provider.
 */
export async function reviewWithModelTeam(
  ports: ModelTeamServicePorts,
  input: ModelTeamReviewInput,
): Promise<ModelTeamReport> {
  const allowed: ModelTeamHelper[] = [];
  const refused: ModelTeamHelper[] = [];
  for (const helper of input.helpers) {
    const isAllowed = !input.signal.aborted && (await ports.consent(helper));
    (isAllowed ? allowed : refused).push(helper);
  }
  // Created after the questions: the time ceiling is for the models, not for reading.
  const review = new ModelTeamReview(ports, input);
  for (const helper of refused) review.note(helper, { failure: ports.consentMissing() });
  return review.run(allowed);
}
