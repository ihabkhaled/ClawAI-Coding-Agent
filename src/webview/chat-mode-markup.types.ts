import type { PermissionMode } from '../core/permission-policy.types';

export interface ChatModeChoice {
  readonly value: PermissionMode;
  readonly label: string;
  readonly description: string;
}
