import { DESKTOP_SCREEN_RELEASED } from '../core/desktop-screen.constants';
import {
  DesktopToolExecutor,
  desktopToolDefinition,
} from '../infrastructure/desktop-tool-executor';

import type { DesktopScreenService } from './desktop-screen-service';
import type { RuntimeToolRegistration } from './runtime-tool-router';

let attached: DesktopScreenService | undefined;

/** Makes the running feature's service the one the tool reaches. Returns the detach. */
export function attachDesktopScreen(service: DesktopScreenService): () => void {
  attached = service;
  return () => {
    if (attached === service) attached = undefined;
  };
}

/**
 * The studio's registration of `desktop.screen`. Empty while the build switch is off, so
 * the router does not know the tool and the model is never told about it. With the switch
 * on, the tool is still left out of a run's catalog while any gate is closed (plan mode,
 * the setting, the organization, case 21). Every call asks the gates again.
 */
export function desktopToolRegistrations(
  released = DESKTOP_SCREEN_RELEASED,
): RuntimeToolRegistration[] {
  return released
    ? [
        {
          definition: desktopToolDefinition,
          executor: new DesktopToolExecutor(() => attached),
          offered: () => attached !== undefined && attached.blockedBy() === undefined,
        },
      ]
    : [];
}
