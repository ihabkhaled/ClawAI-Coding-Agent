import type { PermissionMode } from './permission-policy.types';

/** A link the person typed in full. A bare file name that looks like a domain is not one. */
const TYPED_LINK = /https?:\/\//iu;

/**
 * Asks the server to read text from outside for this run: a pasted link (a read-only
 * run only) or an attachment too large for the model. Sending it promises that every
 * later change in the conversation is put to the person, so bypass mode never sends it.
 */
export function outsideReadingField(turn: {
  readonly typed: string;
  readonly attachments: readonly unknown[] | undefined;
  readonly writes: boolean;
  readonly permissionMode: PermissionMode | undefined;
}): { outsideReading?: true } {
  if (turn.permissionMode === 'BYPASS_PERMISSIONS') return {};
  const reads =
    (turn.attachments?.length ?? 0) > 0 || (!turn.writes && TYPED_LINK.test(turn.typed));
  return reads ? { outsideReading: true } : {};
}
