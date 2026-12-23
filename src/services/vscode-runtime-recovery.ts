import { wasInterruptedMidCall } from '../core/durable-run-journal';

import { planRuntimeStartupRecovery } from './runtime-startup-recovery';
import { recoverRuntimeStudio } from './runtime-studio-execution';
import { settleOrphanRun } from './vscode-runtime-recovery-settlement';

import type { CapabilityManifest } from '../core/runtime/capability-manifest';
import type { VscodeRuntimeBindingStore } from '../infrastructure/vscode-runtime-binding-store';
import type { RunJournalService } from './run-journal-service';
import type { RuntimeStudioExecutionDependencies } from './runtime-studio-execution';
import type { RuntimeStudioInput } from './runtime-studio.types';
import type {
  OrphanRun,
  OrphanRunTransport,
  RecoveryLogger,
} from './vscode-runtime-recovery.types';

interface VscodeRuntimeRecoveryDependencies {
  readonly bindings: VscodeRuntimeBindingStore;
  readonly journals: RunJournalService;
  readonly logger: RecoveryLogger;
  readonly fingerprint: (
    signal: AbortSignal,
  ) => Promise<Parameters<typeof planRuntimeStartupRecovery>[2]>;
  readonly setEpochs: (
    epochs: NonNullable<Parameters<typeof planRuntimeStartupRecovery>[1]>['epochs'],
  ) => void;
  readonly execution: (
    input: RuntimeStudioInput,
    manifest: CapabilityManifest,
  ) => RuntimeStudioExecutionDependencies;
  readonly recover?: typeof recoverRuntimeStudio;
}

/** Records a run that will not be resumed; this window's own is first ended on the server. */
async function setRunAside(
  dependencies: Pick<VscodeRuntimeRecoveryDependencies, 'journals' | 'logger'>,
  transport: OrphanRunTransport | undefined,
  run: OrphanRun,
): Promise<void> {
  const { journal, interrupted, reasons } = run;
  if (transport !== undefined) await settleOrphanRun(transport, run, dependencies.logger);
  await dependencies.journals.save({
    ...journal,
    // Abandoned is final: an interrupted call is reported once and never resumed.
    lifecycle: interrupted ? 'abandoned' : 'blocked-by-drift',
  });
  dependencies.logger.warn('Runtime startup recovery blocked', {
    runId: journal.runId,
    reasons: interrupted ? [...reasons, 'interrupted-tool-call'] : reasons,
  });
}

/**
 * Resumes at most one run left over from an earlier window.
 *
 * A run cut short in the middle of a tool call is ended instead: nobody can say
 * whether the call took effect, so it is neither repeated nor waited for.
 */
export async function recoverVscodeRuntime(
  dependencies: VscodeRuntimeRecoveryDependencies,
  input: RuntimeStudioInput,
  manifest: CapabilityManifest,
): Promise<boolean> {
  const bindings = new Map(
    (await dependencies.bindings.list()).map((binding) => [binding.runId, binding]),
  );
  const journals = [...(await dependencies.journals.list())].sort((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt),
  );
  let notified = false;
  const notifyOnce = (): void => {
    if (notified) return;
    notified = true;
    input.onToolCallInterrupted?.();
  };
  for (const journal of journals) {
    if (['completed', 'cancelled', 'abandoned'].includes(journal.lifecycle)) continue;
    const binding = bindings.get(journal.runId);
    if (binding !== undefined) dependencies.setEpochs(binding.epochs);
    const plan = planRuntimeStartupRecovery(
      journal,
      binding,
      await dependencies.fingerprint(input.signal),
      { processes: new Set<string>(), services: new Set<string>() },
    );
    // Without a binding the run may be live in another window: it is not ours to end.
    const interrupted = binding !== undefined && wasInterruptedMidCall(journal);
    if (binding === undefined || interrupted || !plan.eligible) {
      if (interrupted) notifyOnce();
      const transport =
        binding === undefined ? undefined : dependencies.execution(input, manifest).transport;
      await setRunAside(dependencies, transport, { journal, interrupted, reasons: plan.reasons });
      continue;
    }
    await (dependencies.recover ?? recoverRuntimeStudio)(
      dependencies.execution(input, manifest),
      journal,
      binding,
    );
    return true;
  }
  return false;
}
