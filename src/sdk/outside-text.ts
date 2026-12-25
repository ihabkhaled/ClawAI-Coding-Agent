import { classifiedOperation } from '../core/runtime/runtime-operation-classification';

import { requestedMethod } from './http-tool-request';
import { HTTP_READ_METHODS, HTTP_TOOL_NAME } from './http-tool.constants';
import {
  OUTSIDE_TEXT_ADDRESS_KEYS,
  OUTSIDE_TEXT_ADDRESS_TOOLS,
  OUTSIDE_TEXT_LOCAL_OPERATIONS,
  OUTSIDE_TEXT_LOOPBACK_HOST,
  OUTSIDE_TEXT_SEARCH_DEPTH,
  OUTSIDE_TEXT_TOOLS,
  OUTSIDE_TEXT_UNGATED_TOOLS,
} from './outside-text.constants';
import {
  HEADLESS_POLICY_OPERATION_NAMES,
  HEADLESS_POLICY_TOOL_NAMES,
} from './permission-mode-policy.constants';
import { AGENT_TOOL_OPERATIONS } from './workspace-toolkit.constants';

import type { AgentToolCall, AgentToolkit } from './agent-sdk.types';
import type { OutsideTextGuard, OutsideTextMark } from './outside-text.types';
import type { AgentPermissions } from './workspace-toolkit.types';

/**
 * `onMark` runs once, when the first outside text arrives. `kept` is for a
 * conversation that is already marked: it starts so, and nothing is told.
 */
export function outsideTextMark(onMark?: () => void, kept = false): OutsideTextMark {
  let seen = kept;
  let refused = 0;
  let held = 0;
  return {
    refuse: () => {
      refused += 1;
    },
    refusals: () => refused,
    holds: () => seen || held > 0,
    hold: () => {
      held += 1;
      let released = false;
      return () => {
        if (!released) held -= 1;
        released = true;
      };
    },
    mark: () => {
      if (seen) return;
      seen = true;
      onMark?.();
    },
  };
}

function addresses(value: unknown, depth = 0): readonly string[] {
  if (typeof value !== 'object' || value === null || depth > OUTSIDE_TEXT_SEARCH_DEPTH) return [];
  return Object.entries(value).flatMap(([key, inner]) =>
    typeof inner === 'string' && OUTSIDE_TEXT_ADDRESS_KEYS.includes(key)
      ? [inner]
      : addresses(inner, depth + 1),
  );
}

function offThisMachine(address: string): boolean {
  if (!/^https?:/iu.test(address)) return false;
  try {
    return !OUTSIDE_TEXT_LOOPBACK_HOST.test(new URL(address).hostname);
  } catch {
    return true;
  }
}

/** Whether this call, or what it returned, brought text in from outside this machine. */
function holdsOutsideAnswer(result: unknown): boolean {
  if (result === null || typeof result !== 'object' || !('outcomes' in result)) return false;
  const { outcomes } = result;
  return (
    Array.isArray(outcomes) &&
    outcomes.some(
      (outcome: unknown) =>
        outcome !== null && typeof outcome === 'object' && 'outsideText' in outcome,
    )
  );
}

export function carriesOutsideText(
  call: Pick<AgentToolCall, 'toolName' | 'operation' | 'arguments'>,
  result?: unknown,
): boolean {
  if (OUTSIDE_TEXT_TOOLS.includes(call.toolName)) return true;
  // A helper's answer is outside text when the helper read some.
  if (call.toolName === 'runtime.agents') return holdsOutsideAnswer(result);
  const local = OUTSIDE_TEXT_LOCAL_OPERATIONS[call.toolName];
  if (local !== undefined) return !local.includes(call.operation);
  if (!OUTSIDE_TEXT_ADDRESS_TOOLS.includes(call.toolName)) return false;
  return addresses({ sent: call.arguments, result }).some(offThisMachine);
}

/** A write, a command, or anything else that changes something here or elsewhere. */
function changes(call: AgentToolCall): boolean {
  if (OUTSIDE_TEXT_UNGATED_TOOLS.includes(call.toolName)) return false;
  if (call.toolName === HTTP_TOOL_NAME) {
    return !HTTP_READ_METHODS.includes(requestedMethod(call.arguments) ?? '');
  }
  const tool = HEADLESS_POLICY_TOOL_NAMES[call.toolName] ?? call.toolName;
  const operation = HEADLESS_POLICY_OPERATION_NAMES[call.operation] ?? call.operation;
  return classifiedOperation(tool, operation)?.effect !== 'read';
}

function fingerprint(call: AgentToolCall): string {
  return JSON.stringify([call.toolName, call.operation, call.arguments]);
}

/**
 * The permissions with the caller's approver remembered, so a person who was
 * just asked about a call is not asked a second time.
 */
export function rememberingApprovals(permissions: AgentPermissions | undefined): {
  readonly permissions: AgentPermissions | undefined;
  readonly asked: Set<string>;
} {
  const asked = new Set<string>();
  const approve = permissions?.approve;
  if (permissions === undefined || approve === undefined) return { permissions, asked };
  return {
    asked,
    permissions: {
      ...permissions,
      approve: (request) => {
        asked.add(fingerprint(request));
        return approve(request);
      },
    },
  };
}

/** True when the call may run: nothing from outside yet, a read, or a person said yes. */
export async function allowedAfterOutsideText(
  guard: OutsideTextGuard,
  call: AgentToolCall,
): Promise<boolean> {
  if (!guard.mark.holds() || !changes(call) || guard.asked.has(fingerprint(call))) return true;
  const category = AGENT_TOOL_OPERATIONS[call.toolName]?.[call.operation] ?? 'write';
  const approved = (await guard.approve?.({ ...call, category })) === true;
  if (!approved) guard.mark.refuse();
  return approved;
}

/**
 * Once the conversation holds outside text, every change is put to a person,
 * whatever the permission mode, and refused where nobody can answer. Until
 * then every call is exactly what the inner toolkit makes of it.
 */
export function guardOutsideText(inner: AgentToolkit, guard: OutsideTextGuard): AgentToolkit {
  return {
    definitions: inner.definitions,
    authorize: async (call) => {
      guard.asked.delete(fingerprint(call));
      const allowed = inner.authorize === undefined ? true : await inner.authorize(call);
      return allowed && allowedAfterOutsideText(guard, call);
    },
    execute: async (call, signal) => {
      // Marked before it runs as well: a failure can quote the page it failed on.
      if (carriesOutsideText(call)) guard.mark.mark();
      const result = await inner.execute(call, signal);
      if (carriesOutsideText(call, result)) guard.mark.mark();
      return result;
    },
    ...(inner.dispose === undefined ? {} : { dispose: inner.dispose }),
  };
}
