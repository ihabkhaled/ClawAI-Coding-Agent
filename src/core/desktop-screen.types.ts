export type DesktopBlockCode =
  | 'NOT_RELEASED'
  | 'SETTING_OFF'
  | 'WORKSPACE_UNTRUSTED'
  | 'ORGANIZATION_DENIED'
  | 'PLAN_MODE'
  | 'IMAGE_NOT_SET';

export type DesktopLimitCode =
  'TIME_LIMIT' | 'SCREENSHOT_LIMIT' | 'ACTION_LIMIT' | 'ACTION_RATE' | 'SCREENSHOT_RATE';

export type DesktopDenialCode =
  | 'SECRET_FIELD'
  | 'PAYMENT_TARGET'
  | 'SECURITY_PROMPT'
  | 'CAPTCHA'
  | 'SYSTEM_WINDOW'
  | 'TERMINAL_WINDOW'
  | 'TARGET_UNKNOWN'
  | 'TARGET_NOT_EDITABLE'
  | 'CARD_NUMBER'
  | 'SECRET_TEXT'
  | 'CONTROL_CHARACTERS';

export type DesktopRefusalCode =
  | DesktopBlockCode
  | DesktopLimitCode
  | DesktopDenialCode
  | 'INVALID_ARGUMENTS'
  | 'REPLAYED'
  | 'BUSY'
  | 'CONSENT_REFUSED'
  | 'ACTION_REFUSED'
  | 'SESSION_ENDED'
  | 'SESSION_FAILED'
  | 'FRAME_REQUIRED'
  | 'OUTSIDE_FRAME'
  | 'WINDOW_NOT_LISTED'
  | 'TARGET_CHANGED'
  | 'SCREENSHOT_NOT_SENDABLE'
  | 'SCREENSHOT_INVALID'
  | 'DRIVER_REFUSED';

export type DesktopAdmissionKind = 'screenshot' | 'input' | 'other';

export interface DesktopRunUsage {
  readonly screenshots: number;
  readonly inputActions: number;
  readonly activeMs: number;
}

export type DesktopSessionState =
  'idle' | 'consenting' | 'starting' | 'live' | 'paused' | 'ending' | 'ended';

export type DesktopSessionEvent =
  'ask-consent' | 'consent-given' | 'started' | 'pause' | 'resume' | 'stop' | 'closed';

export type DesktopStopReason =
  | 'agent'
  | 'user'
  | 'time-limit'
  | 'context-changed'
  | 'run-ended'
  | 'security-prompt'
  | 'captcha'
  | 'driver-lost'
  | 'start-failed'
  | 'shutdown';

/** Everything a consent is bound to. A difference in any field ends the session. */
export interface DesktopBinding {
  readonly runId: string;
  readonly accountId: string;
  readonly backendUrl: string;
  readonly workspaceId: string;
  readonly image: string;
  readonly allowTerminals: boolean;
  readonly epochs: string;
}

/** What sits under a coordinate, or holds the keyboard. Untrusted text. */
export interface DesktopTarget {
  readonly known: boolean;
  readonly windowId: string;
  readonly app: string;
  readonly title: string;
  readonly role: string;
  readonly name: string;
  readonly secure: boolean;
  readonly editable: boolean;
}

/** The last picture or listing the model was shown, and how its pixels map to the display. */
export interface DesktopFrame {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly takenAt: number;
  readonly region: DesktopRectangle;
}

export interface DesktopRectangle {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface DesktopPoint {
  readonly x: number;
  readonly y: number;
}

export type DesktopRiskReason =
  | 'consequential-target'
  | 'first-typing'
  | 'stale-picture'
  | 'unexpected-window'
  | 'suspicious-screen';

export type DesktopInjectionCategory =
  | 'hidden-characters'
  | 'instruction'
  | 'role'
  | 'claimed-approval'
  | 'tool-call'
  | 'url'
  | 'encoded-run';

/** One line of the audit trail. It never holds pixels, typed text or window text. */
export interface DesktopReceipt {
  readonly sequence: number;
  readonly operation: string;
  readonly outcome: 'done' | DesktopRefusalCode;
  readonly at: string;
  readonly durationMs: number;
  readonly arguments: Readonly<Record<string, string | number>>;
  readonly approved: boolean;
  readonly risks: readonly DesktopRiskReason[];
  readonly injection: readonly DesktopInjectionCategory[];
}

export interface DesktopVisionModel {
  readonly provider: string;
  readonly model: string;
}
