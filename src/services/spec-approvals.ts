import { z } from 'zod';

import type { SpecRecord } from '../core/spec-document.types';
import type { SpecApprovalsPort, SpecKey } from './spec-service.types';

const APPROVALS_KEY = 'clawAI.specs.approvals.v1';
/** The oldest are forgotten first; a forgotten spec only has to be approved again. */
const MAX_RECORDS = 200;

const stepSchema = z
  .object({ approved: z.string().optional(), basedOn: z.string().optional() })
  .optional();
const recordsSchema = z.record(
  z.string(),
  z.object({ requirements: stepSchema, design: stepSchema, tasks: stepSchema }),
);

interface StatePort {
  get(key: string): unknown;
  update(key: string, value: unknown): Thenable<void>;
}

/**
 * What the user approved, in VS Code's own storage for this window's workspace.
 *
 * Kept out of the repository on purpose: a cloned spec that could say "approved"
 * about itself would start work nobody agreed to. Anything unreadable counts as
 * not approved.
 */
export class SpecApprovals implements SpecApprovalsPort {
  constructor(private readonly state: StatePort) {}

  read(key: SpecKey): SpecRecord {
    const record = this.records()[this.id(key)];
    if (record === undefined) return {};
    const { design, requirements, tasks } = record;
    return {
      ...(requirements === undefined ? {} : { requirements }),
      ...(design === undefined ? {} : { design }),
      ...(tasks === undefined ? {} : { tasks }),
    };
  }

  async write(key: SpecKey, record: SpecRecord): Promise<void> {
    const id = this.id(key);
    const others = Object.entries(this.records()).filter(([known]) => known !== id);
    const kept = [...others, [id, record] as const].slice(-MAX_RECORDS);
    await this.state.update(APPROVALS_KEY, Object.fromEntries(kept));
  }

  private records(): z.infer<typeof recordsSchema> {
    const parsed = recordsSchema.safeParse(this.state.get(APPROVALS_KEY) ?? {});
    return parsed.success ? parsed.data : {};
  }

  private id({ folderKey, name }: SpecKey): string {
    return `${folderKey}\n${name}`;
  }
}
