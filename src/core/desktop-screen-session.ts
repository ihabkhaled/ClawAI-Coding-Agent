import type {
  DesktopBinding,
  DesktopFrame,
  DesktopPoint,
  DesktopSessionEvent,
  DesktopSessionState,
} from './desktop-screen.types';

type Transitions = Readonly<
  Record<DesktopSessionState, Partial<Record<DesktopSessionEvent, DesktopSessionState>>>
>;

/** `stop` leads out of every state that has something to stop, and nothing leads back from `ended`. */
const TRANSITIONS: Transitions = {
  idle: { 'ask-consent': 'consenting', stop: 'ending' },
  consenting: { 'consent-given': 'starting', stop: 'ending' },
  starting: { started: 'live', stop: 'ending' },
  live: { pause: 'paused', stop: 'ending' },
  paused: { resume: 'live', stop: 'ending' },
  ending: { closed: 'ended' },
  ended: {},
};

/** The next state, or undefined when the event is not allowed there. */
export function nextDesktopState(
  state: DesktopSessionState,
  event: DesktopSessionEvent,
): DesktopSessionState | undefined {
  return TRANSITIONS[state][event];
}

export function sameDesktopBinding(left: DesktopBinding, right: DesktopBinding): boolean {
  return (
    left.runId === right.runId &&
    left.accountId === right.accountId &&
    left.backendUrl === right.backendUrl &&
    left.workspaceId === right.workspaceId &&
    left.image === right.image &&
    left.allowTerminals === right.allowTerminals &&
    left.epochs === right.epochs
  );
}

/** A pixel of the frame the model saw as a pixel of the display, or undefined when it is outside. */
export function toDisplayPoint(frame: DesktopFrame, point: DesktopPoint): DesktopPoint | undefined {
  if (point.x < 0 || point.y < 0 || point.x >= frame.width || point.y >= frame.height)
    return undefined;
  const { region } = frame;
  return {
    x: region.x + Math.min(region.w - 1, Math.floor(((point.x + 0.5) * region.w) / frame.width)),
    y: region.y + Math.min(region.h - 1, Math.floor(((point.y + 0.5) * region.h) / frame.height)),
  };
}
