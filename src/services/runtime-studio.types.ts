import type { ArtifactPublisherPort } from '../backend/artifact-client';
import type { FileCreationPort } from '../backend/file-creation-client.types';
import type { MediaCreationPort } from '../backend/media-creation-client.types';
import type { PdfTextPort } from '../backend/pdf-text-client';
import type { RemoteJobPort } from '../backend/remote-job.types';
import type { AgentMailbox } from '../core/agent-mailbox.types';
import type { CrossWindowMailboxPort } from '../core/cross-window-mailbox.types';
import type { FileLeaseService } from '../core/file-lease';
import type { ResearchMode } from '../core/research-mode';
import type { ReviewedChangeSource } from '../core/reviewed-transaction.types';
import type { DeferredToolLoaderPort } from '../core/runtime/runtime-deferred-tools.types';
import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import type { ToolInvocation, ToolResult } from '../core/runtime/runtime-tool-contracts';
import type { RuntimeStartCarriers } from '../core/runtime-start-carriers.types';
import type { AdvisorPort } from '../infrastructure/advisor-tool-executor.types';
import type { UserQuestionPort } from '../infrastructure/ask-user-tool-executor';
import type { ConversationEndPort } from '../infrastructure/end-conversation-tool-executor';
import type { GitToolPort } from '../infrastructure/git-tool-executor.types';
import type { RunGoalPort } from '../infrastructure/goal-tool-executor.types';
import type { SchedulePort } from '../infrastructure/schedule-tool-executor.types';
import type { VscodeFileTransactionAdapter } from '../infrastructure/vscode-file-transaction-adapter';
import type { DeliveredArtifactSink } from '../infrastructure/vscode-filesystem-tool-executor';
import type { AgentTaskService } from './agent-task-service';
import type { DevelopmentServiceManager } from './development-service-manager';
import type { ElevationBrokerService } from './elevation-broker-service';
import type { EvidenceBundleService } from './evidence-bundle-service';
import type { FileTransactionPreview, FileTransactionService } from './file-transaction-service';
import type { FindingsService } from './findings-service';
import type { FlagshipDeliveryService } from './flagship-delivery-service';
import type { IntegrationCoordinatorService } from './integration-coordinator-service';
import type { ProcessSupervisorService } from './process-supervisor-service';
import type { RunJournalService } from './run-journal-service';
import type { SubAgentCoordinatorService } from './sub-agent-coordinator-service';
import type { WebResearchPort } from './web-research.types';
import type { WorkspaceIntelligenceService } from './workspace-intelligence-service';

export interface RuntimeStudioAdvancedTools {
  /** The parent run's tool result limit, which its helpers' answers must fit. */
  readonly toolResultBytes: () => number;
  readonly evidence: EvidenceBundleService;
  readonly files: VscodeFileTransactionAdapter;
  readonly developmentServices: DevelopmentServiceManager;
  readonly subAgents: SubAgentCoordinatorService;
  readonly integration: IntegrationCoordinatorService;
  readonly flagship: FlagshipDeliveryService;
  readonly elevation: ElevationBrokerService;
  readonly activeRunId: () => string;
}

export interface RuntimeStudioWorkspaceTools {
  readonly files: VscodeFileTransactionAdapter;
  readonly transactions: FileTransactionService;
  readonly artifacts: DeliveredArtifactSink;
  readonly processes: ProcessSupervisorService;
  readonly accountId: () => string;
  /** Reads a workspace PDF by page. Nothing sent here is stored. */
  readonly pdfText: PdfTextPort;
  /** Makes images, audio and video; without it `workspace.create-media` is not registered. */
  readonly media?: MediaCreationPort;
  /** Turns text into a finished document; without it `workspace.create-file` is not registered. */
  readonly fileCreation?: FileCreationPort | undefined;
  /** The selected folder's path, for the repository-knowledge tool. */
  readonly workspaceRoot: () => string | undefined;
  /** Who is writing which file; with it, two conversations never change one file at once. */
  readonly leases?: FileLeaseService;
  /** What the reviewer changed or refused on a file approval. */
  readonly reviews?: ReviewedChangeSource;
  /** What written rules keep out of search results. */
  readonly hiddenPaths?: () => Promise<(path: string) => boolean>;
}

export interface RuntimeStudioAnalysisTools {
  readonly questions: UserQuestionPort;
  readonly conversationEnd: ConversationEndPort;
  readonly intelligence: WorkspaceIntelligenceService;
  readonly transactions: FileTransactionService;
  readonly tasks: AgentTaskService;
  readonly journals: RunJournalService;
  readonly research: WebResearchPort;
  /** Publishes a scrubbed workspace file as a hosted page. */
  readonly artifacts: ArtifactPublisherPort;
  readonly advisor: AdvisorPort;
  readonly goal: RunGoalPort;
  /** Timed and recurring agent runs. */
  readonly schedule: SchedulePort;
  /** Remote jobs on the user's paired devices, fired with an idempotency key. */
  readonly remoteJobs: RemoteJobPort;
  /** Creates and removes the session worktree. */
  readonly git: GitToolPort;
  /** The workspace mailbox, addressed as the main session. */
  readonly mailbox: {
    read: () => AgentMailbox;
    write: (mailbox: AgentMailbox) => void;
  };
  /** Other VS Code windows of this user; refuses under zero retention or an untrusted workspace. */
  readonly windowMail?: CrossWindowMailboxPort;
  /** Where an imported scanner report is recorded, beside a reviewer's own. */
  readonly findings: FindingsService;
  /** The epoch generation a loaded workflow must be re-stamped with. */
  readonly currentEpochs: () => ToolInvocation['epochs'];
  readonly files: VscodeFileTransactionAdapter;
  /** F028: loads deferred tool schemas into the running run. */
  readonly toolSearch: DeferredToolLoaderPort;
}

export type RuntimeApprovalPhase = 'waiting' | 'approved' | 'rejected';

/**
 * Why a run left a model: it was rate limited, its credit was used up, or the plan's own limit was reached.
 * `provider-retry` leaves nothing: the same model is tried again because its provider was briefly down.
 * `provider-paused`: the provider kept failing, so it is not tried for a while; `from` and `to` are
 * the same model when nothing took over.
 */
export type ModelFallbackReason =
  'rate-limit' | 'credit' | 'plan' | 'provider-retry' | 'provider-paused';

/** A model switch: the labels and, when known, why. */
export interface ModelFallbackInfo {
  readonly from: string;
  readonly to: string;
  readonly reason?: ModelFallbackReason;
}

export interface RuntimeStudioInput {
  readonly prompt: string;
  /** The user's own words, when the prompt was composed around them. */
  readonly request?: string;
  /**
   * The files the user attached to this request.
   *
   * Carried through to the run so an agentic request sees them. Without it a
   * dropped file reached the model only when the request happened to be
   * conversational, because that path posts an ordinary chat message and
   * those have always carried attachments.
   */
  readonly fileIds?: readonly string[];
  /** Limits the run to local reads: a narrower catalog and a policy no mode can widen. */
  readonly readOnly?: boolean;
  /** Offers no tool at all: the workspace has no read tool. */
  readonly noTools?: boolean;
  /** The composer's Web research choice; narrows or drops the web tool. */
  readonly webMode?: ResearchMode;
  /** Extra run-start fields the server said it accepts. */
  readonly carriers?: RuntimeStartCarriers;
  /** Set on a resumed run whose journal does not say how it was routed. */
  readonly routeUnknown?: boolean;
  readonly threadId: string;
  readonly requestId: string;
  readonly provider?: string;
  readonly model?: string;
  readonly signal: AbortSignal;
  readonly onEvent: (event: RuntimeEvent) => void;
  /** A rate-limited or credit-spent model was replaced by the next `clawAI.fallbackModels` entry. */
  readonly onModelFallback?: (info: ModelFallbackInfo) => void;
  /**
   * A run blocked on the approval dialog looks identical to a run that has
   * hung. Only one Runtime V2 run is active per extension host, so the studio
   * can attribute an approval to the request that asked for it.
   */
  readonly onApproval?: (
    phase: RuntimeApprovalPhase,
    effect: string,
    /** The tool call that asked, so its own row says so. */
    callId?: string,
  ) => void;
  /** A finished call and its whole result, for the panel to show. */
  readonly onToolDetail?: (invocation: ToolInvocation, result: ToolResult) => void;
  /** A file change that reached the workspace while this run was active. */
  readonly onToolDiff?: (preview: FileTransactionPreview) => void;
  /** Recovery only: the conversation of the run being resumed. */
  readonly onResumedThread?: (threadId: string) => void;
  /** Recovery only: a restart cut a tool call short, so its effect is unknown. Called at most once. */
  readonly onToolCallInterrupted?: () => void;
}
