import type { ExtensionSnapshot } from '../core/extension-state';
import type { KeepAwakeHandle } from '../infrastructure/keep-awake-helper.types';

export type KeepAwakeState = Pick<
  ExtensionSnapshot,
  'approvalRequest' | 'generationQueue' | 'questionRequest'
>;

export interface KeepAwakePorts {
  readonly enabled: () => boolean;
  /** Starts the system's helper; throws when there is none. */
  readonly start: (ended: () => void) => KeepAwakeHandle;
  readonly log: (message: string) => void;
}
