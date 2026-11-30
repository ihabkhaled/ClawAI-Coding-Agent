import dns from 'node:dns';
import net from 'node:net';

import { vi } from 'vitest';

/**
 * Two loopback servers on one port that play a rebinding attack. The test mocks
 * the address table so 127.0.0.2 counts as a public address; 127.0.0.1 stays what
 * it is, inside. The guard is answered with the first and the system resolver,
 * which a connection would ask again, with the second. Nothing leaves the machine.
 */
export const PUBLIC_STAND_IN = '127.0.0.2';
export const INTERNAL = '127.0.0.1';

export interface Recorder {
  connections: number;
  /** Everything received, as text: a request line, or a TLS hello that carries the name. */
  received: string;
}

export interface RebindingPair {
  readonly port: number;
  readonly public: Recorder;
  readonly internal: Recorder;
  readonly close: () => Promise<void>;
}

const BODY = '{"ok":true}';

function listen(server: net.Server, port: number, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const address = server.address();
      resolve(typeof address === 'object' && address !== null ? address.port : port);
    });
  });
}

/** Answers a plain HTTP request with 200; anything else (a TLS hello) is recorded and dropped. */
function recorder(record: Recorder, sockets: Set<net.Socket>): net.Server {
  return net.createServer((socket) => {
    record.connections += 1;
    sockets.add(socket);
    socket.on('error', () => socket.destroy());
    socket.once('data', (data) => {
      record.received += data.toString('latin1');
      if (/^(?:GET|POST|HEAD|DELETE) /u.test(record.received)) {
        socket.end(
          `HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: ${String(BODY.length)}\r\nconnection: close\r\n\r\n${BODY}`,
        );
      } else socket.destroy();
    });
  });
}

export async function startRebindingPair(): Promise<RebindingPair> {
  const sockets = new Set<net.Socket>();
  const open: Recorder = { connections: 0, received: '' };
  const inside: Recorder = { connections: 0, received: '' };
  const publicServer = recorder(open, sockets);
  const internalServer = recorder(inside, sockets);
  const port = await listen(internalServer, 0, INTERNAL);
  await listen(publicServer, port, PUBLIC_STAND_IN);
  return {
    port,
    public: open,
    internal: inside,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await Promise.all(
        [publicServer, internalServer].map(
          (server) =>
            new Promise<void>((done) => {
              server.close(() => {
                done();
              });
            }),
        ),
      );
    },
  };
}

/** What a second DNS lookup says for `name`: the inside address. */
export function rebindSystemDns(name: string, to: string = INTERNAL): void {
  const real = dns.lookup;
  vi.spyOn(dns, 'lookup').mockImplementation(((
    host: string,
    options: unknown,
    callback: unknown,
  ) => {
    if (host !== name) {
      Reflect.apply(real, dns, [host, options, callback]);
      return;
    }
    const done = (typeof options === 'function' ? options : callback) as (
      ...values: unknown[]
    ) => void;
    const all = typeof options === 'object' && options !== null && 'all' in options && options.all;
    process.nextTick(() => {
      if (all === true) done(null, [{ address: to, family: 4 }]);
      else done(null, to, 4);
    });
  }) as typeof dns.lookup);
}

/** A guard resolver that gives each listed answer once, then repeats the last. */
export function answering(
  answers: Readonly<Record<string, readonly (readonly string[])[]>>,
): (host: string) => Promise<readonly string[]> {
  const calls = new Map<string, number>();
  return (host) => {
    const list = answers[host];
    if (list === undefined) return Promise.reject(new Error('ENOTFOUND'));
    const call = calls.get(host) ?? 0;
    calls.set(host, call + 1);
    return Promise.resolve(list[Math.min(call, list.length - 1)] ?? []);
  };
}
