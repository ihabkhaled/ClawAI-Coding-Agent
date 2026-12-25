import { z } from 'zod';

import { reviewText } from '../core/approval-card';

import { askConsent } from './clawai-connections-consent';
import { clawAiConnectionLabels } from './clawai-connections-vscode';

import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import type { AppApprovalPorts, AppApprovalQuestion } from './runtime-app-approvals.types';
import type { RuntimeStudioInput } from './runtime-studio.types';
import type { VscodeRuntimeStudio } from './vscode-runtime-studio';

const questionSchema = z.object({
  requestId: z.uuid(),
  appName: z.string().max(200),
  toolName: z.string().max(128),
  toolTitle: z.string().max(200),
  riskLevel: z.enum(['READ', 'WRITE', 'DESTRUCTIVE']),
  argsPreview: z.string().max(4_000),
  options: z.object({
    allowChat: z.boolean(),
    always: z.boolean(),
    alwaysNeedsConfirmation: z.boolean(),
  }),
});

const resolvedSchema = z.object({ requestId: z.string().max(100) });

/**
 * The permission cards of one run (the web chat's consent request, shown in the editor). Only a button on the
 * card answers: nothing in an event, an answer or a file can. A question that ended elsewhere, or with the run,
 * is withdrawn without an answer; Stop refuses it.
 */
function appApprovalCards(ports: AppApprovalPorts, signal: AbortSignal) {
  const open = new Map<string, { controller: AbortController; silent: boolean }>();
  const seen = new Set<string>();

  const show = (question: AppApprovalQuestion): void => {
    // Without its arguments (a private run after a reload) nobody can say yes to it: no card, no change.
    if (question.argsPreview === '' || seen.has(question.requestId)) return;
    seen.add(question.requestId);
    const card = { controller: new AbortController(), silent: false };
    open.set(question.requestId, card);
    void askConsent(
      {
        source: { name: reviewText(question.appName) },
        tool: { name: reviewText(question.toolTitle), riskLevel: question.riskLevel },
        consent: { argsPreview: question.argsPreview, options: question.options },
        requestId: question.requestId,
      },
      {
        ask: ports.ask,
        labels: ports.labels,
        decide: async (requestId, choice, confirm) => {
          if (!card.silent) await ports.decide(requestId, choice, confirm);
        },
      },
      AbortSignal.any([signal, card.controller.signal]),
    ).finally(() => open.delete(question.requestId));
  };

  const withdraw = (requestId: string): void => {
    seen.add(requestId);
    const card = open.get(requestId);
    if (card === undefined) return;
    card.silent = true;
    card.controller.abort();
  };

  return {
    event(event: RuntimeEvent): void {
      if (event.type === 'app.approval.requested') {
        const question = questionSchema.safeParse(event.payload);
        if (question.success) show(question.data);
      }
      if (event.type === 'app.approval.resolved') {
        const done = resolvedSchema.safeParse(event.payload);
        if (done.success) withdraw(done.data.requestId);
      }
    },
    /** A resumed run is read from where it stopped, so its open question is asked from the server again. */
    restore(threadId: string): void {
      void ports
        .pending(threadId)
        .then((questions) => {
          questions.forEach(show);
        })
        .catch(() => undefined);
    },
    close(): void {
      [...open.keys()].forEach(withdraw);
    },
  };
}

/** Runs one run with the permission cards attached to its events. */
export async function withAppApprovals<T>(
  input: RuntimeStudioInput,
  ports: AppApprovalPorts,
  run: (input: RuntimeStudioInput) => Promise<T>,
): Promise<T> {
  const cards = appApprovalCards(ports, input.signal);
  try {
    return await run({
      ...input,
      onEvent: (event) => {
        cards.event(event);
        input.onEvent(event);
      },
      onResumedThread: (threadId) => {
        cards.restore(threadId);
      },
    });
  } finally {
    cards.close();
  }
}

/** The same, with the studio's own card and server routes. A stand-in studio without them runs unchanged. */
export function withStudioAppApprovals<T>(
  studio: Partial<Pick<VscodeRuntimeStudio, 'approvals' | 'backendTools'>>,
  input: RuntimeStudioInput,
  run: (input: RuntimeStudioInput) => Promise<T>,
): Promise<T> {
  const { approvals, backendTools } = studio;
  if (approvals === undefined || backendTools === undefined) return run(input);
  return withAppApprovals(
    input,
    {
      ...backendTools.appConsents,
      ask: (question, signal) => approvals.ask(question, signal),
      labels: clawAiConnectionLabels(),
    },
    run,
  );
}
