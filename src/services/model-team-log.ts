import { z } from 'zod';

import type * as vscode from 'vscode';

const LOG_KEY = 'clawAI.modelTeam.log.v1';
const LOG_ENTRIES = 20;
const logSchema = z.object({ account: z.string(), entries: z.array(z.string()) });

/** The last reviews of this workspace, newest first, readable only by the account that ran them. */
export class ModelTeamLog {
  private memory: { account: string; entries: string[] } | undefined;

  constructor(
    private readonly storage: vscode.Memento,
    /** False under zero data retention: findings quote code, so they stay in memory. */
    private readonly mayPersist: () => boolean,
  ) {}

  entries(account: string): readonly string[] {
    const log = this.memory ?? this.stored();
    return log?.account === account ? log.entries : [];
  }

  async add(account: string, entry: string): Promise<void> {
    this.memory = { account, entries: [entry, ...this.entries(account)].slice(0, LOG_ENTRIES) };
    await this.storage.update(LOG_KEY, this.mayPersist() ? this.memory : undefined);
  }

  private stored(): { account: string; entries: string[] } | undefined {
    const parsed = logSchema.safeParse(this.storage.get(LOG_KEY));
    return parsed.success ? parsed.data : undefined;
  }
}
