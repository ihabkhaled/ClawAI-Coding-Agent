import {
  EDITOR_RAW_TEXT_CHARACTERS,
  EDITOR_UNTRUSTED_NOTE,
  EXTRA_SECRET_ASSIGNMENT,
  EXTRA_SECRET_NAME,
  HIDDEN_VALUE,
} from './editor-readers.constants';
import { neutralizeHiddenCharacters } from './external-text';
import { redactText, redactValue } from './redaction';
import { toTerminalSafeText } from './terminal-output';

import type { DebugState, DebugVariableView } from './debug-state.types';
import type { CleanText, OpenEditorsView, SelectionView } from './editor-readers.types';
import type { DiagnosticsSelection } from './workspace-diagnostics';

/**
 * Text from the editor as a model may see it.
 *
 * The order matters. Colour codes go first, because one in the middle of
 * `password=` hides it from the redactor. Masking comes before the final cut,
 * because a cut can take the name off a secret and leave the value.
 */
export function cleanEditorText(
  raw: string,
  limit: number,
  keep: 'end' | 'start' = 'start',
): CleanText {
  const bounded =
    keep === 'start'
      ? raw.slice(0, EDITOR_RAW_TEXT_CHARACTERS)
      : raw.slice(-EDITOR_RAW_TEXT_CHARACTERS);
  const plain = toTerminalSafeText(bounded).text.replaceAll('\r\n', '\n');
  const masked = redactText(neutralizeHiddenCharacters(plain).text).replace(
    EXTRA_SECRET_ASSIGNMENT,
    `$1${HIDDEN_VALUE}`,
  );
  const truncated = bounded.length < raw.length || masked.length > limit;
  if (masked.length <= limit) return { text: masked, truncated };
  return { text: keep === 'start' ? masked.slice(0, limit) : masked.slice(-limit), truncated };
}

/** A name or title on one line. */
export function cleanEditorLabel(raw: string, limit: number): string {
  return cleanEditorText(raw, limit).text.replaceAll('\n', ' ');
}

/** Whether a variable of this name is hidden whatever its value looks like. */
export function namesSecret(name: string): boolean {
  if (EXTRA_SECRET_NAME.test(name)) return true;
  return Object.values(redactValue({ [name]: '' }) as object).includes(HIDDEN_VALUE);
}

/**
 * One reading as text for the message box. Fenced and labelled as data, and
 * the fence cannot be closed from inside.
 */
function editorBlock(kind: string, lines: readonly string[]): string {
  const body = lines.join('\n').replaceAll(/<\/(?=editor\b)/giu, '<\\/');
  return `<editor kind="${kind}" note="${EDITOR_UNTRUSTED_NOTE}">\n${body}\n</editor>`;
}

export function openEditorsBlock(view: OpenEditorsView): string {
  return editorBlock(
    'open-editors',
    view.editors.map(({ active, dirty, path }) => {
      const marks = [...(active ? ['active'] : []), ...(dirty ? ['unsaved'] : [])];
      return marks.length === 0 ? `- ${path}` : `- ${path} (${marks.join(', ')})`;
    }),
  );
}

export function selectionBlock(view: SelectionView): string {
  const lines = `${String(view.startLine)}-${String(view.endLine)}`;
  return editorBlock('selection', [
    `${view.path} lines ${lines}${view.dirty ? ' (unsaved)' : ''}`,
    view.text,
    ...(view.truncated ? ['[cut here: the selection is longer]'] : []),
  ]);
}

export function problemsBlock(view: DiagnosticsSelection): string {
  const more = view.total - view.diagnostics.length;
  return editorBlock('problems', [
    ...view.diagnostics.map(({ code, column, line, message, path, severity, source }) => {
      const origin = [source, code].filter((part) => part !== undefined).join(' ');
      const place = `${path}:${String(line)}:${String(column)}`;
      return `${place} ${severity}${origin === '' ? '' : ` [${origin}]`}: ${message}`;
    }),
    ...(more > 0 ? [`[${String(more)} more not shown]`] : []),
  ]);
}

function variableLines(variables: readonly DebugVariableView[], indent: string): string[] {
  return variables.flatMap(({ children, name, type, value }) => [
    `${indent}${name}${type === undefined ? '' : ` (${type})`} = ${value}`,
    ...variableLines(children ?? [], `${indent}  `),
  ]);
}

export function debugStateBlock(state: DebugState): string {
  return editorBlock('paused-debugger', [
    `Session: ${state.session} (${state.type})`,
    ...state.threads.map(({ name, selected }) => `Thread: ${name}${selected ? ' (selected)' : ''}`),
    'Call stack, innermost first:',
    ...state.stack.map(({ inspected, line, name, source }) => {
      const place = line === undefined ? source : `${source}:${String(line)}`;
      return `${inspected ? '>' : ' '} ${name} at ${place}`;
    }),
    ...state.scopes.flatMap(({ name, variables }) => [
      `${name}:`,
      ...variableLines(variables, '  '),
    ]),
    ...(state.incomplete ? ['[incomplete: a limit was reached or a part was not answered]'] : []),
  ]);
}
