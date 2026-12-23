import net from 'node:net';

import type { BrowserEngine } from '../core/browser-engine.types';
import type { Browser, Page } from 'playwright-core';

const PROBE_TIMEOUT_MS = 10_000;

/** Tries a WebSocket to this machine, then says whether the page could open a WebRTC connection. */
function socketProbe(port: number): string {
  return `new Promise((done) => {
    const finish = () => done(typeof RTCPeerConnection === 'undefined');
    try {
      const socket = new WebSocket('ws://localhost:${String(port)}/');
      socket.onopen = socket.onerror = socket.onclose = finish;
    } catch { finish(); }
    setTimeout(finish, 3000);
  })`;
}

function unproven(engine: BrowserEngine, why: string): Error {
  return new Error(
    `The ${engine} browser was not used: ${why}, so the network rules cannot be enforced on it. ` +
      'A company policy that sets its own proxy can cause this. Use the chromium engine instead.',
  );
}

async function visit(page: Page, port: number): Promise<{ readonly webRtcOff: boolean }> {
  const webRtcOff: unknown = await page.evaluate(socketProbe(port)).catch(() => false);
  await page
    .goto(`http://127.0.0.1:${String(port)}/`, { timeout: PROBE_TIMEOUT_MS })
    .catch(() => undefined);
  return { webRtcOff: webRtcOff === true };
}

/**
 * Proves on the running browser that the egress proxy is the only way out.
 *
 * A browser installed on the computer can be told by a company policy to use
 * another proxy, whatever it is started with, and Firefox has its own rules for
 * loopback. So before a page is opened, the browser is pointed at a listener on
 * this machine that nothing has allowed: the listener must hear nothing and the
 * proxy must have refused the visit. Call it while the proxy allows no host.
 */
export async function proveEngineGuard(
  browser: Pick<Browser, 'newContext'>,
  engine: BrowserEngine,
  refusals: readonly string[],
): Promise<void> {
  const heard = { connections: 0 };
  const listener = net.createServer((socket) => {
    heard.connections += 1;
    socket.on('error', () => undefined);
    socket.destroy();
  });
  await new Promise<void>((done, fail) => {
    listener.once('error', fail);
    listener.listen(0, '127.0.0.1', done);
  });
  const address = listener.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  try {
    const context = await browser.newContext({ acceptDownloads: false, serviceWorkers: 'block' });
    const { webRtcOff } = await visit(await context.newPage(), port).finally(() => context.close());
    if (heard.connections > 0) {
      throw unproven(engine, 'it connected to this computer without the address check');
    }
    if (!refusals.some((reason) => reason.includes(`127.0.0.1:${String(port)}`))) {
      throw unproven(engine, 'its connections do not pass the address check');
    }
    if (engine === 'firefox' && !webRtcOff) {
      throw unproven(engine, 'its direct media connections (WebRTC) could not be turned off');
    }
  } finally {
    listener.close();
  }
}
