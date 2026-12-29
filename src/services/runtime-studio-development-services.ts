import {
  SocketPortInspector,
  VscodeDevelopmentServiceAdapter,
  VscodeDevelopmentServiceReadiness,
  VscodeServiceCheckpointStore,
} from '../infrastructure/vscode-development-service-adapter';

import { DevelopmentServiceManager } from './development-service-manager';

import type { DevelopmentServiceParts } from './runtime-studio-development-services.types';

/** The long-running services a run can start, wired to this window's processes and containers. */
export function assembleDevelopmentServices(
  parts: DevelopmentServiceParts,
): DevelopmentServiceManager {
  return new DevelopmentServiceManager(
    new VscodeDevelopmentServiceAdapter(
      parts.processes,
      parts.containers,
      parts.files,
      parts.accountId,
      parts.folderKey,
    ),
    new VscodeDevelopmentServiceReadiness(parts.readiness),
    new SocketPortInspector(),
    new VscodeServiceCheckpointStore(parts.workspaceState),
  );
}
