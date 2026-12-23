/** The screen, input and preferences a browser context is made to look like. */
export interface BrowserDeviceProfile {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly deviceScaleFactor: number;
  readonly isMobile: boolean;
  readonly hasTouch: boolean;
  readonly colorScheme?: 'dark' | 'light';
  readonly locale?: string;
  /** Every page is laid out right to left, whatever it says itself. */
  readonly rtl?: true;
}

/** The part of a profile that is handed to the browser as context options. */
export type BrowserDeviceContextOptions = Omit<BrowserDeviceProfile, 'isMobile' | 'rtl'> & {
  readonly isMobile?: boolean;
};

export interface BrowserDevicePreset {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly touch: boolean;
}
