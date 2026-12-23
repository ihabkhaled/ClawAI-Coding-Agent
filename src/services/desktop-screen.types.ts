import type { ContainerOwnershipReceipt } from '../core/container-operation';
import type { DesktopOperation } from '../core/desktop-screen.schema';
import type {
  DesktopBinding,
  DesktopBlockCode,
  DesktopReceipt,
  DesktopRiskReason,
  DesktopRunUsage,
  DesktopSessionState,
  DesktopStopReason,
  DesktopTarget,
  DesktopVisionModel,
} from '../core/desktop-screen.types';

/** The driver inside one container. It is the only thing in the product that sends input. */
export interface DesktopDriverPort {
  request(
    operation: string,
    arguments_: Readonly<Record<string, unknown>>,
    timeoutMs: number,
  ): Promise<unknown>;
  /** Called once, when the driver is gone for any reason. */
  onClosed(listener: () => void): void;
  /** Drops the connection; the driver, and so the container, ends with it. */
  close(): void;
}

export interface DesktopContainerPort {
  /** The content id of a local image. Nothing is pulled. */
  imageId(image: string, signal: AbortSignal): Promise<string>;
  start(
    sessionId: string,
    imageId: string,
    signal: AbortSignal,
  ): Promise<ContainerOwnershipReceipt>;
  connect(container: ContainerOwnershipReceipt): DesktopDriverPort;
  discard(container: ContainerOwnershipReceipt): Promise<void>;
}

export interface DesktopConsentRequest {
  readonly image: string;
  readonly imageId: string;
  readonly allowTerminals: boolean;
  /** Who will receive screenshots; undefined when none can be sent. */
  readonly vision: DesktopVisionModel | undefined;
}

export interface DesktopActionRequest {
  readonly operation: DesktopOperation;
  /** What sits under the pointer or holds the keyboard, already cleaned for display. */
  readonly targets: readonly DesktopTarget[];
  readonly risks: readonly DesktopRiskReason[];
  readonly usage: DesktopRunUsage;
}

/** Every method answers no when the question is closed, and when `signal` aborts. */
export interface DesktopApprovalPort {
  consent(request: DesktopConsentRequest, signal: AbortSignal): Promise<boolean>;
  provider(model: DesktopVisionModel, signal: AbortSignal): Promise<boolean>;
  action(request: DesktopActionRequest, signal: AbortSignal): Promise<boolean>;
  /** A security prompt showed up in the container; may the session go on? */
  resume(signal: AbortSignal): Promise<boolean>;
}

export interface DesktopSessionEnd {
  readonly reason: DesktopStopReason;
  readonly usage: DesktopRunUsage;
}

export interface DesktopSessionDependencies {
  readonly containers: DesktopContainerPort;
  readonly approvals: DesktopApprovalPort;
  readonly vision: () => DesktopVisionModel | undefined;
  readonly now: () => number;
  readonly onState: (state: DesktopSessionState) => void;
  readonly onEnded: (end: DesktopSessionEnd) => void;
  readonly warn: (message: string) => void;
}

export interface DesktopScreenDependencies extends DesktopSessionDependencies {
  /** Why the tool is off, or undefined. Read again before every effect. */
  readonly block: () => DesktopBlockCode | undefined;
  readonly binding: (runId: string) => DesktopBinding;
  /** Sends a verified, redacted picture to the backend and answers its file id. */
  readonly upload: (
    png: Uint8Array,
    name: string,
    signal: AbortSignal,
  ) => Promise<string | undefined>;
  readonly record: (receipt: DesktopReceipt) => void;
}
