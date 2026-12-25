import { DesktopRefusal } from '../core/desktop-refusal';
import { targetDenial, typedTextDenial, windowDenial } from '../core/desktop-screen-denials';
import { injectionCategories } from '../core/desktop-screen-injection';
import { toDisplayPoint } from '../core/desktop-screen-session';
import { screenLabel } from '../core/desktop-screen-text';
import { DESKTOP_DISPLAY } from '../core/desktop-screen.constants';
import {
  driverScreenshotSchema,
  driverTargetSchema,
  driverTreeSchema,
  driverWindowsSchema,
} from '../core/desktop-screen.schema';
import { verifiedScreenshot } from '../core/desktop-screenshot';

import type { DesktopOperation, DesktopOperationOf } from '../core/desktop-screen.schema';
import type {
  DesktopInjectionCategory,
  DesktopPoint,
  DesktopRefusalCode,
  DesktopTarget,
} from '../core/desktop-screen.types';
import type { DesktopSession } from './desktop-session';

/** An operation that passed every check, ready to be asked about and then sent. */
export interface PreparedDesktopAction {
  readonly targets: readonly DesktopTarget[];
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly extraMs: number;
}

export interface DesktopObservation {
  readonly structured: Readonly<Record<string, unknown>>;
  readonly injection: readonly DesktopInjectionCategory[];
  readonly png?: Uint8Array;
  /** Listed windows that are OS security prompts: the user is asked before the run goes on. */
  readonly prompts?: readonly string[];
}

/** `stop` ends the session and never reaches the driver. */
export type LiveDesktopOperation = Exclude<DesktopOperation, { operation: 'stop' }>;
type PointerOperation =
  | DesktopOperationOf<'click'>
  | DesktopOperationOf<'drag'>
  | DesktopOperationOf<'move'>
  | DesktopOperationOf<'scroll'>;
type KeyboardOperation = DesktopOperationOf<'key'> | DesktopOperationOf<'type'>;
type WindowOperation = DesktopOperationOf<'focus'> | DesktopOperationOf<'tree'>;

function refuseWhen(code: DesktopRefusalCode | undefined): void {
  if (code !== undefined) throw new DesktopRefusal(code);
}

/** What the driver must find again before it acts; a different answer is `TARGET_CHANGED`. */
function expected(target: DesktopTarget): Readonly<Record<string, string>> {
  return { windowId: target.windowId, role: target.role, name: target.name };
}

async function probe(session: DesktopSession, point?: DesktopPoint): Promise<DesktopTarget> {
  const target = driverTargetSchema.parse(await session.request('probe', { ...point }));
  session.suspect(injectionCategories([target.name, target.title]));
  return target;
}

function displayPoint(session: DesktopSession, frame: string, point: DesktopPoint): DesktopPoint {
  if (session.frame?.id !== frame) throw new DesktopRefusal('FRAME_REQUIRED');
  const mapped = toDisplayPoint(session.frame, point);
  if (mapped === undefined) throw new DesktopRefusal('OUTSIDE_FRAME');
  return mapped;
}

function pointsOf(operation: PointerOperation): readonly DesktopPoint[] {
  if (operation.operation !== 'drag') return [{ x: operation.x, y: operation.y }];
  return [
    { x: operation.fromX, y: operation.fromY },
    { x: operation.toX, y: operation.toY },
  ];
}

function pointerDetail(operation: PointerOperation): Readonly<Record<string, unknown>> {
  if (operation.operation === 'click') return { button: operation.button, count: operation.count };
  return operation.operation === 'scroll' ? { dx: operation.dx, dy: operation.dy } : {};
}

async function preparePointer(
  session: DesktopSession,
  operation: PointerOperation,
): Promise<PreparedDesktopAction> {
  const points = pointsOf(operation).map((point) => displayPoint(session, operation.frame, point));
  const targets: DesktopTarget[] = [];
  for (const point of points) {
    const target = await probe(session, point);
    refuseWhen(targetDenial(operation.operation, target, session.binding.allowTerminals));
    targets.push(target);
  }
  return {
    targets,
    extraMs: 0,
    arguments: { points, expect: targets.map(expected), ...pointerDetail(operation) },
  };
}

async function prepareKeyboard(
  session: DesktopSession,
  operation: KeyboardOperation,
): Promise<PreparedDesktopAction> {
  if (operation.operation === 'type')
    refuseWhen(typedTextDenial(operation.text, session.typedTail));
  const target = await probe(session);
  refuseWhen(targetDenial(operation.operation, target, session.binding.allowTerminals));
  const expect = [expected(target)];
  if (operation.operation === 'key') {
    const { combo, repeat } = operation;
    return { targets: [target], arguments: { combo, repeat, expect }, extraMs: 0 };
  }
  const { text, delayMs } = operation;
  return {
    targets: [target],
    arguments: { text, delayMs, expect },
    extraMs: text.length * delayMs,
  };
}

function prepareWindow(session: DesktopSession, operation: WindowOperation): PreparedDesktopAction {
  const window = session.listedWindow(operation.windowId);
  if (window === undefined) throw new DesktopRefusal('WINDOW_NOT_LISTED');
  refuseWhen(windowDenial(window, session.binding.allowTerminals));
  const target: DesktopTarget = {
    known: true,
    windowId: window.id,
    app: window.app,
    title: window.title,
    role: 'window',
    name: '',
    secure: false,
    editable: false,
  };
  const bounds =
    operation.operation === 'tree'
      ? { maxNodes: operation.maxNodes, maxDepth: operation.maxDepth }
      : {};
  return { targets: [target], arguments: { windowId: window.id, ...bounds }, extraMs: 0 };
}

function prepareScreenshot(operation: DesktopOperationOf<'screenshot'>): PreparedDesktopAction {
  const { maxEdge, region } = operation;
  const asked = region === undefined ? { maxEdge } : { maxEdge, region };
  return { targets: [], arguments: asked, extraMs: 0 };
}

/** Checks an operation against the live screen. Throws `DesktopRefusal`; nothing has been done yet. */
export async function prepareDesktopAction(
  session: DesktopSession,
  operation: LiveDesktopOperation,
): Promise<PreparedDesktopAction> {
  switch (operation.operation) {
    case 'click':
    case 'drag':
    case 'move':
    case 'scroll':
      return preparePointer(session, operation);
    case 'key':
    case 'type':
      return prepareKeyboard(session, operation);
    case 'focus':
    case 'tree':
      return prepareWindow(session, operation);
    case 'screenshot':
      return prepareScreenshot(operation);
    case 'wait':
      return { targets: [], arguments: { ms: operation.ms }, extraMs: operation.ms };
    case 'windows':
      return { targets: [], arguments: {}, extraMs: 0 };
  }
}

/** A target as the user is shown it: cleaned, shortened, one line per field. */
export function displayTarget(target: DesktopTarget): DesktopTarget {
  return {
    ...target,
    app: screenLabel(target.app),
    title: screenLabel(target.title),
    role: screenLabel(target.role),
    name: screenLabel(target.name),
  };
}

function wholeFrame(session: DesktopSession): string {
  return session.showFrame(DESKTOP_DISPLAY.width, DESKTOP_DISPLAY.height).id;
}

function readWindows(session: DesktopSession, reply: unknown): DesktopObservation {
  const { windows } = driverWindowsSchema.parse(reply);
  session.listWindows(windows);
  return {
    prompts: windows
      .filter((window) => windowDenial(window, true) === 'SECURITY_PROMPT')
      .map(({ id }) => id),
    injection: injectionCategories(windows.flatMap(({ app, title }) => [app, title])),
    structured: {
      frame: wholeFrame(session),
      windows: windows.map((window) => ({
        ...window,
        app: screenLabel(window.app),
        title: screenLabel(window.title),
      })),
    },
  };
}

function readTree(session: DesktopSession, reply: unknown): DesktopObservation {
  const { nodes, truncated } = driverTreeSchema.parse(reply);
  return {
    injection: injectionCategories(nodes.map(({ name }) => name)),
    structured: {
      frame: wholeFrame(session),
      truncated,
      nodes: nodes.map(({ secure, ...node }) => ({
        ...node,
        role: screenLabel(node.role),
        // A password or payment field is shown as its role only.
        name: secure ? '' : screenLabel(node.name),
      })),
    },
  };
}

function readScreenshot(
  session: DesktopSession,
  operation: DesktopOperationOf<'screenshot'>,
  reply: unknown,
): DesktopObservation {
  const shot = driverScreenshotSchema.parse(reply);
  const png = verifiedScreenshot(shot, operation.maxEdge);
  if (png === undefined) throw new DesktopRefusal('SCREENSHOT_INVALID');
  const { width, height, blankedRegions, blankedWindows } = shot;
  const frame = session.showFrame(width, height, operation.region);
  return {
    injection: [],
    png,
    structured: { frame: frame.id, width, height, blankedRegions, blankedWindows },
  };
}

/** Sends a prepared and approved operation, and reads the answer as untrusted data. */
export async function performDesktopAction(
  session: DesktopSession,
  operation: LiveDesktopOperation,
  prepared: PreparedDesktopAction,
): Promise<DesktopObservation> {
  const reply = await session.request(operation.operation, prepared.arguments, prepared.extraMs);
  switch (operation.operation) {
    case 'windows':
      return readWindows(session, reply);
    case 'tree':
      return readTree(session, reply);
    case 'screenshot':
      return readScreenshot(session, operation, reply);
    case 'type':
      session.rememberTyped(operation.text, prepared.targets[0]?.windowId ?? '');
      return { structured: { typedCharacters: operation.text.length }, injection: [] };
    default:
      return { structured: {}, injection: [] };
  }
}
