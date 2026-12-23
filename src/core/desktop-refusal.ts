import type { DesktopRefusalCode } from './desktop-screen.types';

/** A call that ended in a refusal, on its way to the one place that reports it. */
export class DesktopRefusal extends Error {
  constructor(readonly code: DesktopRefusalCode) {
    super(code);
    this.name = 'DesktopRefusal';
  }
}

/** The driver's own refusals that mean something to the model; any other is `DRIVER_REFUSED`. */
const DRIVER_CODES = [
  'SECRET_FIELD',
  'PAYMENT_TARGET',
  'SECURITY_PROMPT',
  'CAPTCHA',
  'SYSTEM_WINDOW',
  'TERMINAL_WINDOW',
  'TARGET_UNKNOWN',
  'TARGET_NOT_EDITABLE',
  'TARGET_CHANGED',
  'WINDOW_NOT_LISTED',
] as const satisfies readonly DesktopRefusalCode[];

export function driverRefusal(code: string): DesktopRefusal {
  return new DesktopRefusal(DRIVER_CODES.find((known) => known === code) ?? 'DRIVER_REFUSED');
}
