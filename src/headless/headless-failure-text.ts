import { describePasswordChange, isPasswordChangeRequired } from '../core/password-change';
import { redactText } from '../core/redaction';

/** The stderr line for a command that starts no run: the page to open, or the redacted reason. */
export function commandFailureText(error: unknown, backendUrl: string, fallback: string): string {
  if (isPasswordChangeRequired(error)) return describePasswordChange(backendUrl);
  return redactText(error instanceof Error ? error.message : fallback);
}
