/**
 * Removes colour and cursor escape sequences from tool output.
 *
 * A test runner or a hook prints them when it thinks it is on a terminal, and
 * they cost the model tokens and hide the words the line is made of.
 */
export function stripTerminalCodes(text: string): string {
  return text.replaceAll(new RegExp(String.raw`\u001B\[[0-9;?]*[ -/]*[@-~]`, 'gu'), '');
}
