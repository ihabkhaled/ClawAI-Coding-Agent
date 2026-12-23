import { neutralizeExternalToolResult, neutralizeHiddenCharacters } from './external-text';
import { redactText, redactValue } from './redaction';

/** One piece of GitHub text: hidden characters marked first, so they cannot split a secret, then redacted. */
export function cleanGitHubText(text: string): string {
  return redactText(neutralizeHiddenCharacters(text).text);
}

/**
 * Everything a GitHub read hands back, at any depth: hidden characters and
 * comments marked, secrets removed. `toolName` has to be one of the tools
 * listed as returning somebody else's text.
 */
export function sealGitHubResult(toolName: string, result: object): Record<string, unknown> {
  return redactValue(neutralizeExternalToolResult(toolName, result)) as Record<string, unknown>;
}
