import process from 'node:process';

/**
 * Refuses to open a real editor window on somebody's desktop.
 *
 * A new window takes focus the moment it opens, so a full-screen game minimizes
 * before anything could minimize the new window: tidying up afterwards cannot
 * work. Linux (a container or CI under xvfb) and CI have no desktop to take over.
 */
export function assertNoDesktopWindow(lane, host = process) {
  if (host.platform === 'linux' || host.env.CI === 'true') return;
  if (host.env.CLAW_ALLOW_DESKTOP_WINDOWS === '1') return;
  throw new Error(
    `The ${lane} opens a real window on this desktop and takes focus from whatever is on screen. ` +
      'Run it in CI, or in a Linux container under xvfb. ' +
      'CLAW_ALLOW_DESKTOP_WINDOWS=1 is for a person at this machine; an agent never sets it.',
  );
}
