/**
 * One pinned request made by a real Node process, so the environment proxy is
 * the runtime's own and not a mock. `env-proxy-rebinding.test.ts` bundles this
 * file and runs it. Argument: JSON `ChildRequest`; output: JSON `ChildReport`.
 *
 * The system resolver is replaced first: `*.test` answers 127.0.0.1, which
 * stands for the second answer of a rebinding name. A request that reaches it
 * was not pinned. Nothing leaves this machine.
 */
import dns from 'node:dns';
import { getEventListeners } from 'node:events';

import { pinnedFetch } from '../../src/sdk/pinned-fetch';

export interface ChildRequest {
  readonly url: string;
  /** The addresses the guard judged. */
  readonly addresses: readonly string[];
  readonly abortAfterMs?: number;
  /** Send this many requests on one signal, then report the listeners left on it. */
  readonly onOneSignal?: number;
}

export interface ChildReport {
  readonly status?: number;
  readonly body?: string;
  readonly error?: string;
  readonly listenersLeft?: number;
}

type Callback = (error: Error | null, address: unknown, family?: number) => void;

const real = dns.lookup;

function rebinding(host: string, options: unknown, callback?: Callback): void {
  const done = (typeof options === 'function' ? options : callback) as Callback;
  if (!host.endsWith('.test')) {
    (real as unknown as (...parameters: unknown[]) => void)(host, options, callback);
  } else if ((options as { all?: boolean }).all === true) {
    done(null, [{ address: '127.0.0.1', family: 4 }]);
  } else done(null, '127.0.0.1', 4);
}

async function onOneSignal(request: ChildRequest, times: number): Promise<ChildReport> {
  const { signal } = new AbortController();
  for (let sent = 0; sent < times; sent += 1) {
    const response = await pinnedFetch(request.url, { signal }, { addresses: request.addresses });
    await response.text();
  }
  await new Promise((done) => setTimeout(done, 200));
  return { listenersLeft: getEventListeners(signal, 'abort').length };
}

async function run(request: ChildRequest): Promise<ChildReport> {
  if (request.onOneSignal !== undefined) return onOneSignal(request, request.onOneSignal);
  try {
    const response = await pinnedFetch(
      request.url,
      request.abortAfterMs === undefined
        ? {}
        : { signal: AbortSignal.timeout(request.abortAfterMs) },
      { addresses: request.addresses },
    );
    return { status: response.status, body: await response.text() };
  } catch (error: unknown) {
    const failure = error as { code?: string; message: string; cause?: { code?: string } };
    return {
      error: `${failure.cause?.code ?? failure.code ?? ''} ${failure.message}`.trim(),
    };
  }
}

dns.lookup = rebinding as unknown as typeof dns.lookup;
void run(JSON.parse(process.argv[2] ?? '{}') as ChildRequest).then((report) => {
  process.stdout.write(JSON.stringify(report), () => {
    process.exit(0);
  });
});
