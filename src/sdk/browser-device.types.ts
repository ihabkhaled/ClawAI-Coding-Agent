/** What a new browser context is made to look like. */
export interface BrowserDeviceProfile {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly deviceScaleFactor: number;
  readonly isMobile: boolean;
  readonly hasTouch: boolean;
  readonly colorScheme?: 'dark' | 'light';
  readonly locale?: string;
}

export interface BrowserDevicePreset {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly touch: boolean;
}
