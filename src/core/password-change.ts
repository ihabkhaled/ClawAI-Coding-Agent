import { errorRecord } from './backend-error-body';
import { LOOPBACK_HOSTS } from './billing-link.constants';
import { joinAppUrl } from './configuration';
import {
  PASSWORD_CHANGE_CAUSE_DEPTH,
  PASSWORD_CHANGE_PATH,
  PASSWORD_CHANGE_REQUIRED_CODE,
  PASSWORD_CHANGE_STATUS,
} from './password-change.constants';

function field(value: unknown, name: string): unknown {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[name]
    : undefined;
}

/**
 * The code when a response is the "change your password first" refusal, else nothing.
 * The server sends it in `code`, in `errorCode`, or in both.
 */
export function passwordChangeRefusal(status: number, body: string): string | undefined {
  if (status !== PASSWORD_CHANGE_STATUS) return undefined;
  const record = errorRecord(body);
  return record?.code === PASSWORD_CHANGE_REQUIRED_CODE ||
    record?.errorCode === PASSWORD_CHANGE_REQUIRED_CODE
    ? PASSWORD_CHANGE_REQUIRED_CODE
    : undefined;
}

/**
 * Whether an error is that refusal, whichever client raised it: the editor's
 * (`refusalCode`), the chat stream (`metadata.code`) or the headless one (`code`).
 * Only the structured fields count, never the message.
 */
export function isPasswordChangeRequired(error: unknown): boolean {
  let current = error;
  for (let depth = 0; depth < PASSWORD_CHANGE_CAUSE_DEPTH; depth += 1) {
    const codes = [
      field(current, 'refusalCode'),
      field(field(current, 'metadata'), 'code'),
      field(current, 'code'),
    ];
    if (codes.includes(PASSWORD_CHANGE_REQUIRED_CODE)) return true;
    current = field(current, 'cause');
  }
  return false;
}

/**
 * The change-password page of the web app at `frontendUrl`. Nothing for an address
 * the connection settings would refuse: not http(s), plain http off this machine,
 * or one that carries credentials, a query or a fragment.
 */
export function passwordChangePageUrl(frontendUrl: string): string | undefined {
  try {
    return joinAppUrl(frontendUrl, PASSWORD_CHANGE_PATH);
  } catch {
    return undefined;
  }
}

/**
 * The page for a CLI, which knows only the API address. A hosted server serves both
 * from one origin; a local port does not, so nothing is guessed.
 */
export function passwordChangePageForBackend(backendUrl: string): string | undefined {
  if (!URL.canParse(backendUrl)) return undefined;
  const url = new URL(backendUrl);
  return LOOPBACK_HOSTS.includes(url.hostname) ? undefined : passwordChangePageUrl(url.origin);
}

/** The English sentence for the CLI and the SDK, with the address when it is known. */
export function describePasswordChange(backendUrl: string): string {
  const page =
    passwordChangePageForBackend(backendUrl) ?? `${PASSWORD_CHANGE_PATH} in the ClawAI web app`;
  return `You must change your ClawAI password before you can continue. Open ${page} and then run the command again.`;
}
