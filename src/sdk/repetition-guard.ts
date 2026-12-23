import { createRepetitionWatch } from '../core/repetition-guard';
import { createRuntimeNoProgressWatch } from '../core/runtime/runtime-no-progress';
import { EXECUTOR_FAILURE_CODE } from '../core/runtime/runtime-no-progress.constants';
import { runtimeRepetitionClass } from '../core/runtime/runtime-repetition';

import {
  COMMAND_TOOL_NAME,
  GIT_CHANGING_OPERATIONS,
  GIT_TOOL_NAME,
  NOTES_TOOL_NAME,
  NOTE_OPERATIONS,
  READ_OPERATIONS,
} from './repetition-guard.constants';
import { SHELL_TOOL_NAME } from './shell-tool.constants';

import type {
  RepetitionCallKind,
  RepetitionGuardOptions,
  StuckInfo,
} from '../core/repetition-guard.types';
import type { AgentToolCall, AgentToolkit } from './agent-sdk.types';
import type { RepetitionGuard } from './repetition-guard.types';

export { repetitionKey, repetitionTarget } from '../core/repetition-guard';

/** A look, a note to self, or a change; anything not known to be harmless counts as a change. */
export function repetitionKind(call: AgentToolCall): RepetitionCallKind {
  if (READ_OPERATIONS[call.toolName]?.includes(call.operation) === true) return 'read';
  if (call.toolName === NOTES_TOOL_NAME && NOTE_OPERATIONS.includes(call.operation)) return 'note';
  return 'change';
}

/** A call that changed the workspace whether or not it reported success. */
function alwaysChanges(call: AgentToolCall): boolean {
  return (
    call.toolName === COMMAND_TOOL_NAME ||
    call.toolName === SHELL_TOOL_NAME ||
    (call.toolName === GIT_TOOL_NAME && GIT_CHANGING_OPERATIONS.includes(call.operation))
  );
}

/** The error as the model gets it: the note first, because a long message is cut at its end. */
function withNote(note: string | undefined, message: string, error: unknown): unknown {
  return note === undefined ? error : new Error(`${note} ${message}`, { cause: error });
}

/**
 * Watches the calls a run makes and breaks a loop before it eats the budget; see the core engine.
 *
 * Different calls that keep failing for one cause are caught too: the model is
 * told to change strategy and, much later, the run is stuck the same way. A
 * refusal never counts, and a tool whose answer changes over time only advises.
 */
export function createRepetitionGuard(options: RepetitionGuardOptions): RepetitionGuard {
  let stuck: StuckInfo | undefined;
  const onStuck = (info: StuckInfo): void => {
    if (stuck !== undefined) return;
    stuck = info;
    options.onStuck(info);
  };
  const watch = createRepetitionWatch({ onStuck });
  const noProgress = createRuntimeNoProgressWatch({
    onStuck: (info) => {
      onStuck({ ...info, sameCause: true });
    },
  });
  const guard = (inner: AgentToolkit): AgentToolkit => ({
    ...inner,
    execute: async (call, signal) => {
      const kind = repetitionKind(call);
      const verdict = watch.begin(call, kind);
      if (verdict.action === 'refuse') return watch.annotate(verdict.result);
      let result: unknown;
      try {
        result = await (signal === undefined ? inner.execute(call) : inner.execute(call, signal));
      } catch (error) {
        watch.failed(alwaysChanges(call));
        const message = error instanceof Error ? error.message : 'Tool failed';
        const note = noProgress.failed(
          call,
          { code: EXECUTOR_FAILURE_CODE, message },
          runtimeRepetitionClass(call).guarded,
        );
        throw withNote(note, message, error);
      }
      noProgress.succeeded(kind);
      watch.succeeded(call, kind, result);
      return watch.annotate(result);
    },
  });
  return { guard, stuck: () => stuck };
}
