import { randomUUID } from 'node:crypto';

import { DesktopRunLimits } from '../core/desktop-screen-limits';
import { nextDesktopState } from '../core/desktop-screen-session';
import {
  DESKTOP_DISPLAY,
  DESKTOP_LIMITS,
  DESKTOP_TYPED_TAIL_CHARACTERS,
} from '../core/desktop-screen.constants';
import { driverHelloSchema } from '../core/desktop-screen.schema';

import type { ContainerOwnershipReceipt } from '../core/container-operation';
import type { DriverWindows } from '../core/desktop-screen.schema';
import type {
  DesktopBinding,
  DesktopFrame,
  DesktopInjectionCategory,
  DesktopRectangle,
  DesktopRefusalCode,
  DesktopSessionEvent,
  DesktopSessionState,
  DesktopStopReason,
} from '../core/desktop-screen.types';
import type { DesktopDriverPort, DesktopSessionDependencies } from './desktop-screen.types';

const DRIVER_REPLY_MS = 15_000;
const WHOLE_DISPLAY: DesktopRectangle = {
  x: 0,
  y: 0,
  w: DESKTOP_DISPLAY.width,
  h: DESKTOP_DISPLAY.height,
};

type ListedWindow = DriverWindows['windows'][number];

/**
 * One consent, one container, one run. It is created for a run, ends once, and is
 * never reused: the container is removed with everything that was in it.
 */
export class DesktopSession {
  readonly id = randomUUID();
  /** Salts the hashes of typed text in the receipts; never written anywhere. */
  readonly salt = randomUUID();
  readonly limits: DesktopRunLimits;
  readonly consentedProviders = new Set<string>();
  readonly typedInto = new Set<string>();
  /** Security prompt windows the user was already asked about. */
  readonly askedPrompts = new Set<string>();
  typedTail = '';
  frame: DesktopFrame | undefined;

  private stateValue: DesktopSessionState = 'idle';
  private readonly controller = new AbortController();
  private container: ContainerOwnershipReceipt | undefined;
  private driver: DesktopDriverPort | undefined;
  private timer: NodeJS.Timeout | undefined;
  private stopping: Promise<void> | undefined;
  private frames = 0;
  private windows: ReadonlyMap<string, ListedWindow> = new Map();
  private firstWindows: ReadonlySet<string> | undefined;
  private readonly suspicions = new Set<DesktopInjectionCategory>();

  constructor(
    readonly binding: DesktopBinding,
    private readonly dependencies: DesktopSessionDependencies,
  ) {
    this.limits = new DesktopRunLimits(dependencies.now);
  }

  get state(): DesktopSessionState {
    return this.stateValue;
  }

  /** Settles once the container of a stopped session is removed. */
  get ending(): Promise<void> | undefined {
    return this.stopping;
  }

  /** Aborts when the session stops, so a pending question or upload stops with it. */
  get signal(): AbortSignal {
    return this.controller.signal;
  }

  get suspicious(): boolean {
    return this.suspicions.size > 0;
  }

  /** Asks for consent and starts the container. Answers why it did not, or undefined when live. */
  async open(): Promise<DesktopRefusalCode | undefined> {
    this.move('ask-consent');
    this.timer = setTimeout(() => void this.stop('time-limit'), DESKTOP_LIMITS.activeMs);
    this.timer.unref();
    try {
      const imageId = await this.dependencies.containers.imageId(this.binding.image, this.signal);
      if (!(await this.agreed(imageId))) {
        const stopped = this.stopped();
        await this.stop('user');
        return stopped ? 'SESSION_ENDED' : 'CONSENT_REFUSED';
      }
      this.move('consent-given');
      await this.start(imageId);
      return this.live() ? undefined : 'SESSION_ENDED';
    } catch (error: unknown) {
      if (this.stopped()) return 'SESSION_ENDED';
      this.dependencies.warn(
        `The desktop container did not start: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      await this.stop('start-failed');
      return 'SESSION_FAILED';
    }
  }

  live(): boolean {
    return this.stateValue === 'live';
  }

  /** One request to the driver. Only a live session can send one. */
  request(
    operation: string,
    arguments_: Readonly<Record<string, unknown>>,
    extraMs = 0,
  ): Promise<unknown> {
    if (this.driver === undefined || !this.live())
      return Promise.reject(new Error('The desktop session is not live'));
    return this.driver.request(operation, arguments_, DRIVER_REPLY_MS + extraMs);
  }

  /** Holds every action while the user decides about a security prompt. */
  async pauseAndAsk(): Promise<void> {
    this.move('pause');
    const goOn = await this.dependencies.approvals.resume(this.signal);
    if (this.stopped()) return;
    if (goOn) this.move('resume');
    else await this.stop('security-prompt');
  }

  /** The kill path. The driver is cut off first, in the same tick, then the container is removed. */
  stop(reason: DesktopStopReason): Promise<void> {
    // Closing the driver reports it lost, in this same tick, before `stopping` is set.
    if (this.stopping === undefined && ['ending', 'ended'].includes(this.stateValue))
      return Promise.resolve();
    this.stopping ??= this.teardown(reason);
    return this.stopping;
  }

  showFrame(width: number, height: number, region = WHOLE_DISPLAY): DesktopFrame {
    this.frames += 1;
    this.frame = {
      id: `frame-${String(this.frames)}`,
      width,
      height,
      region,
      takenAt: this.dependencies.now(),
    };
    return this.frame;
  }

  frameAgeMs(): number {
    return this.frame === undefined
      ? Number.POSITIVE_INFINITY
      : this.dependencies.now() - this.frame.takenAt;
  }

  listWindows(windows: readonly ListedWindow[]): void {
    this.windows = new Map(windows.map((window) => [window.id, window]));
    this.firstWindows ??= new Set(this.windows.keys());
  }

  listedWindow(id: string): ListedWindow | undefined {
    return this.windows.get(id);
  }

  /** True for a window that appeared after the first listing, so something the agent did opened it. */
  openedByAgent(id: string): boolean {
    return this.windows.has(id) && this.firstWindows?.has(id) === false;
  }

  suspect(categories: readonly DesktopInjectionCategory[]): void {
    for (const category of categories) this.suspicions.add(category);
  }

  rememberTyped(text: string, windowId: string): void {
    this.typedTail = `${this.typedTail}${text}`.slice(-DESKTOP_TYPED_TAIL_CHARACTERS);
    this.typedInto.add(windowId);
  }

  private stopped(): boolean {
    return this.controller.signal.aborted;
  }

  private async agreed(imageId: string): Promise<boolean> {
    const { image, allowTerminals } = this.binding;
    const vision = this.dependencies.vision();
    const answer = await this.dependencies.approvals.consent(
      { image, imageId, allowTerminals, vision },
      this.signal,
    );
    if (!answer || this.stopped()) return false;
    if (vision !== undefined) this.consentedProviders.add(vision.provider);
    return true;
  }

  private async start(imageId: string): Promise<void> {
    const { containers } = this.dependencies;
    const container = await containers.start(this.id, imageId, this.signal);
    // Stopped while the engine was still starting it: nobody else knows this container exists.
    if (this.stopped()) {
      await containers.discard(container);
      return;
    }
    this.container = container;
    const driver = containers.connect(container);
    this.driver = driver;
    driver.onClosed(() => void this.stop('driver-lost'));
    const hello = await driver.request(
      'hello',
      { allowTerminals: this.binding.allowTerminals },
      DRIVER_REPLY_MS,
    );
    driverHelloSchema.parse(hello);
    if (!this.stopped()) this.move('started');
  }

  private async teardown(reason: DesktopStopReason): Promise<void> {
    this.move('stop');
    clearTimeout(this.timer);
    this.driver?.close();
    this.controller.abort();
    if (this.container !== undefined) {
      try {
        await this.dependencies.containers.discard(this.container);
      } catch {
        // The driver has lost its connection and ends the container itself (dead-man switch).
        this.dependencies.warn('The desktop container could not be removed; it ends by itself.');
      }
    }
    this.typedTail = '';
    this.move('closed');
    this.dependencies.onEnded({ reason, usage: this.limits.usage() });
  }

  private move(event: DesktopSessionEvent): void {
    const next = nextDesktopState(this.stateValue, event);
    if (next === undefined)
      throw new Error(`Desktop session cannot ${event} while ${this.stateValue}`);
    this.stateValue = next;
    this.dependencies.onState(next);
  }
}
