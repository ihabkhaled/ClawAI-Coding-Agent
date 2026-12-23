import type { IncidentSigner, OwnIncidentEvents } from '../backend/incident-client.types';
import type { DiagnosticBatch, DiagnosticEvent } from '../core/diagnostic-report-event.types';
import type { ExtensionState } from '../core/extension-state';
import type { ToolDefinition } from '../core/runtime/runtime-tool-contracts';
import type { InstallationKey } from '../infrastructure/installation-key.types';

export interface DiagnosticQueuePort {
  add(scope: string, event: DiagnosticEvent): Promise<boolean>;
  peek(scope: string, limit: number, now: number): Promise<readonly DiagnosticEvent[]>;
  remove(scope: string, events: readonly DiagnosticEvent[]): Promise<void>;
  clear(): Promise<void>;
}

export interface InstallationKeyPort {
  load(scope: string): Promise<InstallationKey | undefined>;
  loadOrCreate(scope: string): Promise<InstallationKey>;
  save(scope: string, key: InstallationKey): Promise<void>;
  forget(scope: string): Promise<void>;
}

export interface IncidentPort {
  register(signer: IncidentSigner, signal: AbortSignal): Promise<string>;
  send(signer: IncidentSigner, keyId: string, body: string, signal: AbortSignal): Promise<void>;
  revoke(keyId: string, signal: AbortSignal): Promise<void>;
  mine(): Promise<OwnIncidentEvents>;
  deleteMine(): Promise<number>;
}

export interface DiagnosticReportDependencies {
  readonly state: Pick<ExtensionState, 'snapshot' | 'subscribe'>;
  readonly definitions: () => readonly ToolDefinition[];
  readonly queue: DiagnosticQueuePort;
  readonly keys: InstallationKeyPort;
  readonly incidents: IncidentPort;
  /** The setting is on in the USER settings and the user agreed to the current list. */
  readonly consented: () => boolean;
  /** Nothing else forbids it right now: retention, editor telemetry, workspace trust. */
  readonly allowed: () => boolean;
  /** Names the signed-in account on this backend, or undefined when signed out. */
  readonly scope: () => string | undefined;
  readonly logger: { info(message: string): void };
  readonly extensionVersion: string;
  readonly platform: string;
  readonly now: () => number;
  readonly eventId: () => string;
}

export interface DiagnosticPreview {
  readonly batch: DiagnosticBatch;
  /** True when nothing is waiting and the batch only shows the shape. */
  readonly example: boolean;
}
