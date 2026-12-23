import { toTerminalSafeText } from '../core/terminal-output';

/**
 * C1 controls act as escape sequences in some terminals (U+009B is a whole
 * `ESC [`), and direction overrides reorder the line a person is reading.
 */
const HIDDEN_CONTROLS = /[\u0080-\u009f\u202a-\u202e\u2066-\u2069]/gu;

/**
 * Model or tool text as this runner may print it: no escape sequence, no other
 * control character and no direction override survives, so text can never move
 * the cursor, clear the screen or draw a false approval question.
 */
export function terminalText(value: string): string {
  return toTerminalSafeText(value).text.replaceAll('\r\n', '\n').replace(HIDDEN_CONTROLS, '');
}
