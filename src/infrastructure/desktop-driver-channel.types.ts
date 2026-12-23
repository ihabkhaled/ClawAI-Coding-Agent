/** The two ends of a `docker exec` as the channel needs them, so a test can stand in for it. */
export interface DesktopDriverPipe {
  write(line: string): void;
  onText(listener: (text: string) => void): void;
  onEnd(listener: () => void): void;
  end(): void;
}
