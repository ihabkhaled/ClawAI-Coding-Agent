import {
  VscodeFlagshipCheckpointReconciler,
  VscodeFlagshipCheckpointStore,
} from '../infrastructure/flagship-tool-executor';

import { FlagshipDeliveryService } from './flagship-delivery-service';
import {
  CoordinatedFlagshipSubAgentPort,
  RuntimeFlagshipStageAdapter,
} from './runtime-flagship-stage-adapter';

type StageArguments = ConstructorParameters<typeof RuntimeFlagshipStageAdapter>;
type ReconcilerArguments = ConstructorParameters<typeof VscodeFlagshipCheckpointReconciler>;

export interface FlagshipDeliveryParts {
  readonly workspaceState: ConstructorParameters<typeof VscodeFlagshipCheckpointStore>[0];
  readonly subAgents: ConstructorParameters<typeof CoordinatedFlagshipSubAgentPort>[0];
  readonly epochs: StageArguments[1] & ReconcilerArguments[1];
  readonly integration: StageArguments[2];
  readonly folderKey: ReconcilerArguments[0];
  readonly hostIdentityHash: ReconcilerArguments[2];
}

/** Assembles flagship delivery for the studio: its stages, its checkpoints and their recovery. */
export function assembleFlagshipDelivery(parts: FlagshipDeliveryParts): FlagshipDeliveryService {
  return new FlagshipDeliveryService(
    new RuntimeFlagshipStageAdapter(
      new CoordinatedFlagshipSubAgentPort(parts.subAgents),
      parts.epochs,
      parts.integration,
    ),
    new VscodeFlagshipCheckpointStore(parts.workspaceState),
    { update: () => undefined },
    new VscodeFlagshipCheckpointReconciler(parts.folderKey, parts.epochs, parts.hostIdentityHash),
  );
}
