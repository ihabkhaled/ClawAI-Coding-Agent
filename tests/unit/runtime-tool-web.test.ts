import { describe, expect, it, vi } from 'vitest';

import {
  WebResearchOperations,
  webResearchToolDefinition,
} from '../../src/core/web-research-operations';
import { WebResearchToolExecutor } from '../../src/infrastructure/web-research-tool-executor';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { WebResearchPort } from '../../src/services/web-research.types';

const epochs = { account: 1, workspace: 1, target: 1, policy: 1 };

function invocation(operation: string, args: Record<string, unknown>): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'invocation:web',
    runId: 'runtime:web',
    turnId: 'turn:web',
    toolName: 'workspace.web',
    toolVersion: '2.0.0',
    operation,
    arguments: args,
    targetId: 'target:workspace',
    epochs,
    idempotencyKey: 'idempotency:web',
    requestedAt: '2026-09-09T12:00:00.000Z',
  } as ToolInvocation;
}

function port(finalUrl = 'https://zod.dev/'): WebResearchPort {
  return {
    search: vi.fn(async () => ({
      runId: 'run-1',
      providerId: 'brave',
      query: 'zod',
      results: [{ id: 'r1', title: 'Zod', url: 'https://zod.dev' }],
    })),
    fetch: vi.fn(async () => ({
      url: 'https://zod.dev',
      finalUrl,
      httpStatus: 200,
      content: 'Schema validation',
    })),
  };
}

describe('workspace.web arguments reach the research port', () => {
  it('sends the search query, result cap and provider, with the abort signal', async () => {
    const research = port();
    const controller = new AbortController();

    const output = await new WebResearchToolExecutor(research).execute(
      invocation('search', { query: '  zod  ', maxResults: 3, providerId: 'brave' }),
      controller.signal,
    );

    expect(research.search).toHaveBeenCalledWith(
      { query: 'zod', maxResults: 3, providerId: 'brave' },
      controller.signal,
    );
    expect(output.structured).toMatchObject({
      providerId: 'brave',
      results: [{ title: 'Zod', url: 'https://zod.dev', snippet: null, publishedAt: null }],
    });
  });

  it('sends the fetch url, timeout and refresh flag, with the abort signal', async () => {
    const research = port();
    const controller = new AbortController();

    await new WebResearchToolExecutor(research).execute(
      invocation('fetch', { url: 'https://zod.dev', timeoutMs: 5_000, refresh: true }),
      controller.signal,
    );

    expect(research.fetch).toHaveBeenCalledWith(
      { url: 'https://zod.dev/', timeoutMs: 5_000, refresh: true },
      controller.signal,
    );
  });

  it('extract fetches once and returns the page text with its links digest', async () => {
    const research = port();

    const output = await new WebResearchToolExecutor(research).execute(
      invocation('extract', { url: 'https://zod.dev' }),
    );

    expect(research.fetch).toHaveBeenCalledTimes(1);
    expect(output.structured).toMatchObject({ content: 'Schema validation', truncated: false });
  });
});

describe('workspace.web refuses bad input and makes no call', () => {
  it.each([
    ['search', {}],
    ['search', { query: '   ' }],
    ['search', { query: 'a', maxResults: 26 }],
    ['search', { query: 'a', maxResults: 0 }],
    ['search', { query: 'a', surprise: true }],
    ['fetch', {}],
    ['fetch', { url: '' }],
    ['fetch', { url: 'https://a.dev', timeoutMs: 10 }],
    ['fetch', { url: 'https://a.dev', extra: 1 }],
    ['fetch', { url: 'not a url' }],
    ['fetch', { url: 'ftp://a.dev/file' }],
    ['fetch', { url: 'https://user:pw@a.dev/' }],
    ['fetch', { url: 'http://localhost:8080/' }],
    ['extract', { url: 'http://10.0.0.1/' }],
    ['crawl', {}],
  ])('%s %j', async (operation, args) => {
    const research = port();

    await expect(
      new WebResearchToolExecutor(research).execute(invocation(operation, args)),
    ).rejects.toThrow();
    expect(research.search).not.toHaveBeenCalled();
    expect(research.fetch).not.toHaveBeenCalled();
  });

  it('withholds a page whose redirect ended on a private address', async () => {
    const research = port('http://169.254.169.254/latest/');

    await expect(
      new WebResearchToolExecutor(research).execute(invocation('fetch', { url: 'https://a.dev' })),
    ).rejects.toThrow(/private address/u);
  });

  it('names the refusal for an unknown operation and never calls the port', async () => {
    const research = port();

    await expect(
      new WebResearchOperations(research).run('mirror', { url: 'https://a.dev' }),
    ).rejects.toThrow(/Unknown web operation/u);
    expect(research.fetch).not.toHaveBeenCalled();
  });
});

describe('workspace.web definition', () => {
  it('advertises exactly the operations the runner handles', async () => {
    const runner = new WebResearchOperations(port());

    for (const operation of webResearchToolDefinition.operations) {
      const failure = await runner.run(operation, 7).then(
        () => undefined,
        (error: unknown) => (error instanceof Error ? error.message : String(error)),
      );
      expect(failure).toBeDefined();
      expect(failure).not.toMatch(/Unknown web operation/u);
    }
  });
});
