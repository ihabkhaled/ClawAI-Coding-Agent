export function assertNoDesktopWindow(
  lane: string,
  host?: {
    readonly platform: string;
    readonly env: Readonly<Record<string, string | undefined>>;
  },
): void;
