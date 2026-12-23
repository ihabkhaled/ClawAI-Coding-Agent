import type { ModelTeamHelper, ModelTeamReport } from '../core/model-team.types';
import type { ModelTeamReviewer } from './model-team-service.types';
import type { ModelTeamSettings } from './model-team-settings.types';
import type { ModelTeamPanelState } from './model-team-wording.types';

/** The selected model's name, the account it belongs to, and the helpers that still exist. */
export interface ModelTeamSession {
  readonly accountId: string;
  readonly primary: string;
  /** The chosen helpers that are in the signed-in catalogue and are not the primary. */
  readonly helpers: readonly ModelTeamHelper[];
}

export interface ModelTeamControllerPorts {
  settings(): ModelTeamSettings;
  /** Nothing when signed out, or when the workspace is not trusted. */
  session(helperKeys: readonly string[]): ModelTeamSession | undefined;
  /** The uncommitted change; nothing outside the top folder of a repository. */
  change(): Promise<string | undefined>;
  isExcluded(path: string): boolean;
  readonly review: ModelTeamReviewer;
  show(panel: ModelTeamPanelState): void;
  /** A plain message for something the user asked for. */
  tell(message: string): void;
  record(accountId: string, report: ModelTeamReport): Promise<void>;
  /** For failures of a review nobody asked for by hand: logged, never shown over the user's work. */
  warn(message: string): void;
}
