import {
  debugScopesSchema,
  debugStackSchema,
  debugThreadsSchema,
  debugVariablesSchema,
} from './debug-state.schema';
import { cleanEditorLabel, namesSecret } from './editor-readers';
import {
  DEBUG_LAZY_VALUE,
  DEBUG_MAX_FRAMES,
  DEBUG_MAX_SCOPES,
  DEBUG_MAX_SIBLINGS,
  DEBUG_MAX_THREADS,
  DEBUG_MAX_VARIABLES,
  DEBUG_VALUE_CHARACTERS,
  EDITOR_LABEL_CHARACTERS,
  HIDDEN_VALUE,
} from './editor-readers.constants';

import type {
  DebugFrameView,
  DebugReadLimits,
  DebugReadRequest,
  DebugScopeView,
  DebugSourcePlace,
  DebugState,
  DebugThreadView,
  DebugVariableView,
  PausedDebugTarget,
} from './debug-state.types';
import type { z } from 'zod';

type RawFrame = z.infer<typeof debugStackSchema>['stackFrames'][number];
type RawVariable = z.infer<typeof debugVariablesSchema>['variables'][number];

interface PlacedFrame {
  readonly frame: RawFrame;
  readonly place: DebugSourcePlace;
}

const label = (value: string): string => cleanEditorLabel(value, EDITOR_LABEL_CHARACTERS);

function sourceText(place: DebugSourcePlace): string {
  if (place.kind === 'workspace') return place.path;
  return place.kind === 'excluded' ? '[excluded file]' : '[outside the workspace folder]';
}

function frameView({ frame, place }: PlacedFrame, inspected: number | undefined): DebugFrameView {
  return {
    name: place.kind === 'excluded' ? '[hidden]' : label(frame.name),
    source: sourceText(place),
    ...(place.kind === 'workspace' && frame.line !== undefined ? { line: frame.line } : {}),
    inspected: frame.id === inspected,
  };
}

/**
 * One reading of a paused program, through four read requests only.
 *
 * `evaluate`, `setVariable`, `continue` and the like cannot be expressed here:
 * the port takes `DebugReadRequest`. A lazy variable (a getter) is named and
 * not expanded, because expanding one runs the program's code.
 */
class DebugStateReading {
  private left = DEBUG_MAX_VARIABLES;
  private incomplete = false;
  private readonly signal: AbortSignal;

  constructor(
    private readonly target: PausedDebugTarget,
    private readonly limits: DebugReadLimits,
    private readonly caller: AbortSignal | undefined,
  ) {
    const timeout = AbortSignal.timeout(limits.timeoutMs);
    this.signal = caller === undefined ? timeout : AbortSignal.any([caller, timeout]);
  }

  async read(): Promise<DebugState> {
    const threads = await this.threads();
    const { threadId } = this.target;
    const reply = await this.ask('stackTrace', {
      threadId,
      startFrame: 0,
      levels: DEBUG_MAX_FRAMES,
    });
    const { stackFrames } = debugStackSchema.parse(reply);
    const placed = this.bounded(stackFrames, DEBUG_MAX_FRAMES).map((frame) => ({
      frame,
      place: this.target.place(frame.source?.path),
    }));
    const inspected = this.inspectedFrame(placed);
    const scopes = inspected === undefined ? [] : await this.scopes(inspected);
    this.caller?.throwIfAborted();
    // References die when the program moves; values read across that are not one state.
    if (!this.target.stillPaused()) {
      throw new Error('The program moved on while it was being read. Read it again when it stops.');
    }
    return {
      session: label(this.target.sessionName),
      type: label(this.target.sessionType),
      threads,
      stack: placed.map((entry) => frameView(entry, inspected)),
      scopes,
      incomplete: this.incomplete,
    };
  }

  /** The frame the user picked, or the nearest caller, whose file may be shown. */
  private inspectedFrame(placed: readonly PlacedFrame[]): number | undefined {
    const picked = placed.findIndex(({ frame }) => frame.id === this.target.frameId);
    return placed.slice(Math.max(picked, 0)).find(({ place }) => place.kind === 'workspace')?.frame
      .id;
  }

  private async threads(): Promise<DebugThreadView[]> {
    const reply = await this.optional('threads', {});
    const parsed = debugThreadsSchema.safeParse(reply);
    if (!parsed.success) return [];
    return this.bounded(parsed.data.threads, DEBUG_MAX_THREADS).map(({ id, name }) => ({
      name: label(name),
      selected: id === this.target.threadId,
    }));
  }

  private async scopes(frameId: number): Promise<DebugScopeView[]> {
    const parsed = debugScopesSchema.safeParse(await this.optional('scopes', { frameId }));
    if (!parsed.success) return [];
    // An expensive scope (globals, registers) is one the adapter asks not to be opened unasked.
    const cheap = parsed.data.scopes.filter(({ expensive }) => !expensive);
    const views: DebugScopeView[] = [];
    for (const { name, variablesReference } of this.bounded(cheap, DEBUG_MAX_SCOPES)) {
      const variables = await this.variables(variablesReference, this.limits.depth);
      views.push({ name: label(name), variables });
    }
    return views;
  }

  private async variables(variablesReference: number, depth: number): Promise<DebugVariableView[]> {
    if (variablesReference === 0) return [];
    if (this.left === 0) {
      this.incomplete = true;
      return [];
    }
    const reply = await this.optional('variables', { variablesReference });
    const parsed = debugVariablesSchema.safeParse(reply);
    if (!parsed.success) return [];
    // `[[Prototype]]` and other engine internals say nothing about the program's state.
    const own = parsed.data.variables.filter(({ name }) => !name.startsWith('[['));
    const shown = this.bounded(own, Math.min(DEBUG_MAX_SIBLINGS, this.left));
    this.left -= shown.length;
    const views: DebugVariableView[] = [];
    for (const variable of shown) views.push(await this.variable(variable, depth));
    return views;
  }

  private async variable(raw: RawVariable, depth: number): Promise<DebugVariableView> {
    const name = label(raw.name);
    if (namesSecret(raw.name)) return { name, value: HIDDEN_VALUE };
    if (raw.presentationHint?.lazy === true) return { name, value: DEBUG_LAZY_VALUE };
    const children = depth > 1 ? await this.variables(raw.variablesReference, depth - 1) : [];
    return {
      name,
      value: cleanEditorLabel(raw.value, DEBUG_VALUE_CHARACTERS),
      ...(raw.type === undefined || raw.type === '' ? {} : { type: label(raw.type) }),
      ...(children.length === 0 ? {} : { children }),
    };
  }

  private bounded<T>(items: readonly T[], limit: number): readonly T[] {
    if (items.length > limit) this.incomplete = true;
    return items.slice(0, limit);
  }

  /** A part the adapter refuses or never answers is left out; the user's own stop is not swallowed. */
  private async optional(command: DebugReadRequest, args: object): Promise<unknown> {
    try {
      return await this.ask(command, args);
    } catch {
      this.caller?.throwIfAborted();
      this.incomplete = true;
      return undefined;
    }
  }

  private async ask(command: DebugReadRequest, args: object): Promise<unknown> {
    const { signal } = this;
    signal.throwIfAborted();
    let stop = (): void => undefined;
    const stopped = new Promise<never>((_resolve, reject) => {
      stop = (): void => {
        reject(new Error('The debugger did not answer in time.'));
      };
      signal.addEventListener('abort', stop, { once: true });
    });
    try {
      return await Promise.race([this.target.request(command, args), stopped]);
    } finally {
      signal.removeEventListener('abort', stop);
    }
  }
}

export async function readDebugState(
  target: PausedDebugTarget,
  limits: DebugReadLimits,
  signal?: AbortSignal,
): Promise<DebugState> {
  return new DebugStateReading(target, limits, signal).read();
}
