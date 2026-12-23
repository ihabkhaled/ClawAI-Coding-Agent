import { DESKTOP_LIMITS } from './desktop-screen.constants';

import type {
  DesktopAdmissionKind,
  DesktopLimitCode,
  DesktopRunUsage,
} from './desktop-screen.types';

/** What one run may still do. A limit is a refusal with a reason, never a silent drop. */
export class DesktopRunLimits {
  private readonly startedAt: number;
  private screenshots = 0;
  private inputActions = 0;
  private lastScreenshotAt = Number.NEGATIVE_INFINITY;
  private lastInputAt = Number.NEGATIVE_INFINITY;

  constructor(private readonly now: () => number) {
    this.startedAt = now();
  }

  /** Why this call is over a limit, or undefined. It changes nothing. */
  refusal(kind: DesktopAdmissionKind): DesktopLimitCode | undefined {
    if (this.now() - this.startedAt >= DESKTOP_LIMITS.activeMs) return 'TIME_LIMIT';
    if (kind === 'screenshot') return this.screenshotRefusal();
    return kind === 'input' ? this.inputRefusal() : undefined;
  }

  /** Counts a call just before it reaches the container, so a failed one is spent too. */
  spend(kind: DesktopAdmissionKind): void {
    if (kind === 'screenshot') {
      this.screenshots += 1;
      this.lastScreenshotAt = this.now();
    }
    if (kind === 'input') {
      this.inputActions += 1;
      this.lastInputAt = this.now();
    }
  }

  usage(): DesktopRunUsage {
    return {
      screenshots: this.screenshots,
      inputActions: this.inputActions,
      activeMs: Math.max(0, this.now() - this.startedAt),
    };
  }

  private screenshotRefusal(): DesktopLimitCode | undefined {
    if (this.screenshots >= DESKTOP_LIMITS.screenshots) return 'SCREENSHOT_LIMIT';
    const gap = this.now() - this.lastScreenshotAt;
    return gap < DESKTOP_LIMITS.screenshotGapMs ? 'SCREENSHOT_RATE' : undefined;
  }

  private inputRefusal(): DesktopLimitCode | undefined {
    if (this.inputActions >= DESKTOP_LIMITS.inputActions) return 'ACTION_LIMIT';
    return this.now() - this.lastInputAt < DESKTOP_LIMITS.actionGapMs ? 'ACTION_RATE' : undefined;
  }
}
