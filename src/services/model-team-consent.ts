import * as vscode from 'vscode';
import { z } from 'zod';

import type { ModelTeamHelper } from '../core/model-team.types';

const CONSENT_KEY = 'clawAI.modelTeam.consent.v1';
const consentSchema = z.record(z.string(), z.array(z.string()));

/**
 * Which providers each account has allowed to receive code changes.
 *
 * Kept outside settings so nothing but the answer to the question can grant it.
 */
export class ModelTeamConsent {
  constructor(
    private readonly storage: vscode.Memento,
    private readonly accountId: () => string | undefined,
  ) {}

  /** Asks the first time only. Closing the question is a no, and is asked again next time. */
  async ensure(helper: ModelTeamHelper): Promise<boolean> {
    const account = this.accountId();
    if (account === undefined) return false;
    if (this.granted(account).includes(helper.provider)) return true;
    const allow = vscode.l10n.t('Allow');
    const answer = await vscode.window.showWarningMessage(
      vscode.l10n.t('Send code changes to {0}?', helper.provider),
      {
        modal: true,
        detail: vscode.l10n.t(
          'To review your work, {0} receives the start of your request and the changed lines of your files. Known secret formats are masked and secret files are left out, but no filter is perfect. Allow this only if your code may be shared with this provider.',
          helper.displayName,
        ),
      },
      allow,
    );
    // An account that changed while the question was open did not answer it.
    if (answer !== allow || this.accountId() !== account) return false;
    await this.storage.update(CONSENT_KEY, {
      ...this.all(),
      [account]: [...new Set([...this.granted(account), helper.provider])],
    });
    return true;
  }

  async withdrawAll(): Promise<void> {
    await this.storage.update(CONSENT_KEY, undefined);
  }

  private all(): Record<string, string[]> {
    const parsed = consentSchema.safeParse(this.storage.get(CONSENT_KEY));
    return parsed.success ? parsed.data : {};
  }

  private granted(account: string): readonly string[] {
    return this.all()[account] ?? [];
  }
}
