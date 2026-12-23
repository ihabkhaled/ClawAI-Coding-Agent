import { beforeEach, describe, expect, it, vi } from 'vitest';

const showWarningMessage = vi.fn();

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: unknown[]) =>
      message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])),
  },
  window: { showWarningMessage: (...args: unknown[]) => showWarningMessage(...args) },
}));

const { desktopApprovals } = await import('../../src/services/desktop-screen-dialogs');

async function consentDetail(platform: NodeJS.Platform): Promise<string> {
  showWarningMessage.mockResolvedValue(undefined);
  await desktopApprovals(platform).consent(
    { allowTerminals: false, image: 'img', imageId: 'sha256:1', vision: undefined },
    new AbortController().signal,
  );
  const options = showWarningMessage.mock.calls[0]?.[1] as { detail: string };
  return options.detail;
}

describe('desktop consent text names the stop key of the platform', () => {
  beforeEach(() => {
    showWarningMessage.mockReset();
  });

  it('says Cmd on macOS', async () => {
    const detail = await consentDetail('darwin');
    expect(detail).toContain('Cmd+Alt+Shift+Escape');
    expect(detail).not.toContain('Ctrl+Alt+Shift+Escape');
  });

  it.each(['win32', 'linux'] as const)('says Ctrl on %s', async (platform) => {
    const detail = await consentDetail(platform);
    expect(detail).toContain('Ctrl+Alt+Shift+Escape');
    expect(detail).not.toContain('Cmd+');
  });
});
