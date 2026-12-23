import { z } from 'zod';

import {
  DEBUG_DEFAULT_DEPTH,
  DEBUG_MAX_DEPTH,
  EDITOR_DEFAULT_PROBLEMS,
  EDITOR_LABEL_CHARACTERS,
  EDITOR_MAX_PROBLEMS,
  EDITOR_TOOL_NAME,
  EDITOR_UNTRUSTED_NOTE,
} from '../core/editor-readers.constants';
import { DIAGNOSTIC_SEVERITIES } from '../core/workspace-diagnostics';

import { EDITOR_TOOL_DESCRIPTION, EDITOR_TOOL_INPUT_SCHEMA } from './editor-tool.constants';

import type { EditorReaders } from '../core/editor-readers.types';
import type { ToolDefinition, ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type {
  RuntimeToolExecutionOutput,
  RuntimeToolExecutorPort,
} from '../services/runtime-tool-dispatcher';

export const editorToolDefinition: ToolDefinition = {
  schemaVersion: '2.0',
  name: EDITOR_TOOL_NAME,
  version: '1.0.0',
  description: EDITOR_TOOL_DESCRIPTION,
  operations: ['open-editors', 'selection', 'problems', 'terminal', 'debugger'],
  riskClasses: ['inspect'],
  targetIds: ['target:workspace'],
  inputSchema: EDITOR_TOOL_INPUT_SCHEMA,
};

const argumentsSchema = z
  .object({
    path: z.string().min(1).max(4_096).optional(),
    minimumSeverity: z.enum(DIAGNOSTIC_SEVERITIES).default('warning'),
    maxResults: z.number().int().min(1).max(EDITOR_MAX_PROBLEMS).default(EDITOR_DEFAULT_PROBLEMS),
    terminal: z.string().min(1).max(EDITOR_LABEL_CHARACTERS).optional(),
    depth: z.number().int().min(1).max(DEBUG_MAX_DEPTH).default(DEBUG_DEFAULT_DEPTH),
  })
  .strict();

type EditorToolInput = z.output<typeof argumentsSchema>;

/**
 * `workspace.editor`: what the user has open, selected, printed and paused.
 *
 * The policy asks for every `terminal` and `debugger` call before this runs.
 * The switch is read again here, so turning the setting off stops a run that
 * was already offered the tool.
 */
export class EditorToolExecutor implements RuntimeToolExecutorPort {
  constructor(private readonly readers: () => EditorReaders | undefined) {}

  async execute(
    invocation: ToolInvocation,
    signal?: AbortSignal,
  ): Promise<RuntimeToolExecutionOutput> {
    if (invocation.toolName !== EDITOR_TOOL_NAME) throw new Error('Unknown editor tool');
    const readers = this.readers();
    if (readers?.enabled() !== true) {
      throw new Error(`${EDITOR_TOOL_NAME} is off. Only the user can turn it on, in settings.`);
    }
    const input = argumentsSchema.parse(invocation.arguments);
    signal?.throwIfAborted();
    const view = await this.read(readers, invocation.operation, input, signal);
    return { structured: { ...view, note: EDITOR_UNTRUSTED_NOTE } };
  }

  private async read(
    readers: EditorReaders,
    operation: string,
    input: EditorToolInput,
    signal: AbortSignal | undefined,
  ): Promise<object> {
    switch (operation) {
      case 'open-editors':
        return readers.openEditors(signal);
      case 'selection':
        return (
          (await readers.selection(signal)) ?? {
            available: false,
            reason: 'No file that may be shown is active in the editor.',
          }
        );
      case 'problems': {
        const { maxResults, minimumSeverity, path } = input;
        const query = { maxResults, minimumSeverity, ...(path === undefined ? {} : { path }) };
        return readers.problems(query, signal);
      }
      case 'terminal':
        return this.terminal(readers, input.terminal);
      case 'debugger':
        return (
          (await readers.debugState(input.depth, signal)) ?? {
            available: false,
            reason: 'No debugged program is paused at a stack frame. Do not retry; tell the user.',
          }
        );
      default:
        throw new Error('Unknown editor operation');
    }
  }

  private terminal(readers: EditorReaders, name: string | undefined): object {
    const commands = readers.terminalCommands(name);
    if (commands.length > 0) return { commands };
    return {
      available: false,
      reason:
        'No finished command can be read. Shell integration must be active, and only commands ' +
        'started after ClawAI loaded are seen.',
    };
  }
}
