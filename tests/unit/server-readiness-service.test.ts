import http from 'node:http';

import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));

import { VscodeDevelopmentServiceReadiness } from '../../src/infrastructure/vscode-development-service-adapter';
import { ServerReadinessService } from '../../src/services/server-readiness-service';

describe('ServerReadinessService process evidence', () => {
  it('binds process state and logs to the admitted runtime run', async () => {
    const processEvidence = vi.fn(() => ({
      running: true,
      logs: 'server ready',
    }));
    const service = new ServerReadinessService(
      () => ({
        allowedOrigins: ['https://claw.local'],
        privateOrigins: ['https://claw.local'],
        allowExternalNavigationWithApproval: false,
        allowDownloads: false,
        maxDownloadBytes: 1024,
      }),
      { evidence: processEvidence },
      vi.fn(async () => new Response('', { status: 200 })),
      async () => ['127.0.0.1'],
    );

    await expect(
      service.wait(
        { url: 'https://claw.local/health', processSessionId: 'process:owned-0001' },
        'runtime:owned-0001',
      ),
    ).resolves.toMatchObject({
      ready: true,
      processRunning: true,
      processLogs: 'server ready',
    });
    expect(processEvidence).toHaveBeenCalledWith('process:owned-0001', 'runtime:owned-0001');
  });

  it('uses the owned process receipt when checking development-service readiness', async () => {
    const processEvidence = vi.fn(() => ({ running: true, logs: 'ready' }));
    const readiness = new ServerReadinessService(
      () => ({
        allowedOrigins: ['https://claw.local'],
        privateOrigins: ['https://claw.local'],
        allowExternalNavigationWithApproval: false,
        allowDownloads: false,
        maxDownloadBytes: 1024,
      }),
      { evidence: processEvidence },
      vi.fn(async () => new Response('', { status: 200 })),
      async () => ['127.0.0.1'],
    );
    const adapter = new VscodeDevelopmentServiceReadiness(readiness);

    await expect(
      adapter.wait(
        {
          serviceId: 'api',
          label: 'API',
          kind: 'process',
          targetId: 'target:workspace',
          dependencies: [],
          expectedPorts: [4000],
          readinessUrl: 'https://claw.local/health',
          environmentOverlay: {},
          restartPolicy: 'on-change',
          maxRestarts: 2,
          restartWindowMs: 60_000,
        },
        {
          instanceId: 'service:api-0001',
          serviceId: 'api',
          ownerRunId: 'runtime:owned-0001',
          targetId: 'target:workspace',
          lifecycle: 'starting',
          startedAt: '2026-08-02T00:00:00.000Z',
          updatedAt: '2026-08-02T00:00:00.000Z',
          restartCount: 0,
          processReceipt: {
            sessionId: 'process:owned-0001',
            ownerId: 'account:owned-0001',
            runId: 'runtime:owned-0001',
            targetId: 'target:workspace',
            pid: 1000,
            executableHash: `sha256:${'a'.repeat(64)}`,
            startedAt: '2026-08-02T00:00:00.000Z',
          },
          ports: [4000],
          recentLog: '',
          logTruncated: false,
        },
      ),
    ).resolves.toBe(true);
    expect(processEvidence).toHaveBeenCalledWith('process:owned-0001', 'runtime:owned-0001');
  });
});

describe('ServerReadinessService connections', () => {
  it('lets go of an answer that never ends, as a live-reload stream does', async () => {
    let released: (() => void) | undefined;
    const closed = new Promise<void>((resolve) => (released = resolve));
    const server = http.createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      response.write('data: ready\n\n');
      response.once('close', () => released?.());
    });
    await new Promise<void>((done) => {
      server.listen(0, '127.0.0.1', done);
    });
    const address = server.address();
    const origin = `http://127.0.0.1:${String(typeof address === 'object' ? address?.port : 0)}`;
    const service = new ServerReadinessService(
      () => ({
        allowedOrigins: [origin],
        privateOrigins: [origin],
        allowExternalNavigationWithApproval: false,
        allowDownloads: false,
        maxDownloadBytes: 1024,
      }),
      { evidence: () => ({ running: true, logs: '' }) },
    );

    await expect(
      service.wait({ url: `${origin}/events`, attempts: 1 }, 'runtime:owned-0001'),
    ).resolves.toMatchObject({ ready: true });
    await expect(closed).resolves.toBeUndefined();
    server.closeAllConnections();
    server.close();
  }, 5_000);
});
