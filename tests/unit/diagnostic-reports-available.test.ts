import { describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({
  showInformationMessage: vi.fn(
    async (..._values: unknown[]): Promise<string | undefined> => undefined,
  ),
}));

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  window: { showInformationMessage: editor.showInformationMessage },
  workspace: {},
}));

import { IncidentClient } from '../../src/backend/incident-client';
import {
  reportsNotAvailable,
  toggleDiagnosticReports,
  type DiagnosticReportCommandDependencies,
} from '../../src/services/diagnostic-report-commands';

const signal = new AbortController().signal;
const CHALLENGE = 'c'.repeat(43);

function clientAnswering(answer: Response | Error, signedIn = true) {
  const fetcher = vi.fn<typeof fetch>();
  if (answer instanceof Error) fetcher.mockRejectedValue(answer);
  else fetcher.mockResolvedValue(answer);
  const client = new IncidentClient(
    () => ({
      integrationRequest: vi.fn() as never,
      currentAccessToken: async () => (signedIn ? 'session' : undefined),
      authorizationUrl: (path) => `https://claw.example/app${path}`,
    }),
    { fetcher },
  );
  return { client, fetcher };
}

describe('IncidentClient.available', () => {
  it('is true when the server answers the challenge', async () => {
    const { client, fetcher } = clientAnswering(
      new Response(JSON.stringify({ challenge: CHALLENGE }), { status: 200 }),
    );
    expect(await client.available(signal)).toBe(true);
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://claw.example/app/api/v1/incidents/challenge');
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: 'GET', redirect: 'error' });
  });

  it.each([404, 502, 503])('is false when the server answers %i', async (status) => {
    const { client } = clientAnswering(new Response('', { status }));
    expect(await client.available(signal)).toBe(false);
  });

  it('is false when the server cannot be reached', async () => {
    const { client } = clientAnswering(new Error('connect ECONNREFUSED'));
    expect(await client.available(signal)).toBe(false);
  });

  it('is false, and asks nothing, when nobody is signed in', async () => {
    const { client, fetcher } = clientAnswering(new Response('{}'), false);
    expect(await client.available(signal)).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('is false for an answer that is not a challenge', async () => {
    const { client } = clientAnswering(new Response(JSON.stringify({ hello: 1 }), { status: 200 }));
    expect(await client.available(signal)).toBe(false);
  });
});

function dependencies(available: boolean): DiagnosticReportCommandDependencies {
  return {
    service: {} as never,
    incidents: {} as never,
    consented: () => false,
    allowed: () => true,
    available: async () => available,
    setConsent: vi.fn(async () => undefined),
  };
}

describe('turning failure reports on', () => {
  it('does not show the consent screen while the server has no incident service', async () => {
    editor.showInformationMessage.mockClear();
    const deps = dependencies(false);

    await toggleDiagnosticReports(deps);

    expect(deps.setConsent).toHaveBeenCalledWith(false);
    expect(editor.showInformationMessage).toHaveBeenCalledTimes(1);
    expect(String(editor.showInformationMessage.mock.calls[0]?.[0])).toMatch(/not available/u);
  });

  it('shows the consent screen when the server has it', async () => {
    editor.showInformationMessage.mockClear();
    editor.showInformationMessage.mockResolvedValueOnce(undefined);
    const deps = dependencies(true);

    await toggleDiagnosticReports(deps);

    expect(String(editor.showInformationMessage.mock.calls[0]?.[0])).toMatch(
      /Send failure reports/u,
    );
  });

  it('puts a setting switched on by hand back off', async () => {
    const deps = dependencies(false);
    await reportsNotAvailable(deps);
    expect(deps.setConsent).toHaveBeenCalledWith(false);
  });
});
