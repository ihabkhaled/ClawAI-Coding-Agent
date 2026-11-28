import { z } from 'zod';

import { durableRunJournalSchema, withStoredApprovalReceipts } from '../core/durable-run-journal';
import { runtimeToolInputSchemas } from '../core/runtime/runtime-tool-input-schemas';

import type { ToolDefinition, ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { RunJournalService } from '../services/run-journal-service';
import type {
  RuntimeToolExecutionOutput,
  RuntimeToolExecutorPort,
} from '../services/runtime-tool-dispatcher';

export const runJournalToolDefinition: ToolDefinition = {
  schemaVersion: '2.0',
  name: 'runtime.journal',
  version: '2.0.0',
  description: 'Persist, inspect, safely export, search, or delete an encrypted runtime journal.',
  operations: ['save', 'load', 'search', 'safe-export', 'delete'],
  riskClasses: ['inspect', 'workspace-write'],
  targetIds: ['target:workspace'],
  inputSchema: runtimeToolInputSchemas.journal,
};

const runIdSchema = z.string().min(8).max(200);

export class RunJournalToolExecutor implements RuntimeToolExecutorPort {
  constructor(private readonly journals: RunJournalService) {}

  async execute(invocation: ToolInvocation): Promise<RuntimeToolExecutionOutput> {
    if (invocation.toolName !== runJournalToolDefinition.name)
      throw new Error('Unknown journal tool');
    if (invocation.operation === 'save') {
      await this.journals.save(await this.keepingHostReceipts(invocation.arguments.journal));
      return { structured: { saved: true } };
    }
    if (invocation.operation === 'search') {
      // The facets are read from the same arguments bag as the query, so a
      // caller that only knows about `query` keeps working unchanged.
      const journals = await this.journals.search({
        query: z.string().max(500).default('').parse(invocation.arguments.query),
        ...(invocation.arguments.lifecycle === undefined
          ? {}
          : { lifecycle: invocation.arguments.lifecycle }),
        ...(invocation.arguments.label === undefined ? {} : { label: invocation.arguments.label }),
        ...(invocation.arguments.pinned === undefined
          ? {}
          : { pinned: invocation.arguments.pinned }),
        ...(invocation.arguments.updatedSince === undefined
          ? {}
          : { updatedSince: invocation.arguments.updatedSince }),
      });
      return { structured: { journals } };
    }
    const runId = runIdSchema.parse(invocation.arguments.runId);
    if (invocation.operation === 'load') {
      return { structured: { journal: (await this.journals.load(runId)) ?? null } };
    }
    if (invocation.operation === 'safe-export') {
      return { structured: { journal: await this.journals.safeExport(runId) } };
    }
    if (invocation.operation === 'delete') {
      await this.journals.delete(runId);
      return { structured: { deleted: true, runId } };
    }
    throw new Error('Unknown journal operation');
  }

  /** Approval receipts are the host's record of the user, not something a tool call writes. */
  private async keepingHostReceipts(candidate: unknown): Promise<unknown> {
    const parsed = durableRunJournalSchema.safeParse(candidate);
    // An invalid candidate goes to `save` as it is, which refuses it with its own error.
    if (!parsed.success) return candidate;
    return withStoredApprovalReceipts(parsed.data, await this.journals.load(parsed.data.runId));
  }
}
