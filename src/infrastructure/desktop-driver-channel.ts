import { DESKTOP_CONNECT_COMMAND, desktopContainerIdSchema } from '../core/desktop-container';
import { driverRefusal } from '../core/desktop-refusal';
import { DESKTOP_RULES } from '../core/desktop-screen.constants';
import { driverReplySchema } from '../core/desktop-screen.schema';
import { inheritedEnvironment } from '../core/inherited-environment';

import { spawnFromPath } from './spawn-from-path';

import type { ContainerOwnershipReceipt } from '../core/container-operation';
import type { DesktopDriverPipe } from './desktop-driver-channel.types';

const HEARTBEAT_MS = 1_000;
/** One reply: the largest picture as base64, and room for a full tree. */
const MAX_REPLY_CHARACTERS = Math.ceil(DESKTOP_RULES.maximumImageBytes / 3) * 4 + 1_048_576;

interface PendingRequest {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
  readonly timer: NodeJS.Timeout;
}

/**
 * One line of JSON out, one line back, over the stdio of `docker exec`. No port is
 * opened on either side. A driver that is late, silent or speaks anything else is cut
 * off, and it ends its container when it is: that is the dead-man switch. A frozen driver
 * cannot end anything, so it must answer each ping, and the session removes its container
 * when it stops answering (case 48).
 */
export class DesktopDriverChannel {
  private readonly pending = new Map<number, PendingRequest>();
  private readonly closedListeners: (() => void)[] = [];
  private readonly heartbeat: NodeJS.Timeout;
  private buffer = '';
  /** Pings sent since the driver last said anything. Undefined until it has said something. */
  private unanswered: number | undefined;
  private nextId = 1;
  private closed = false;

  constructor(private readonly pipe: DesktopDriverPipe) {
    pipe.onText((text) => {
      this.receive(text);
    });
    pipe.onEnd(() => {
      this.close();
    });
    this.heartbeat = setInterval(() => {
      // Counted in pings, not in time: a busy editor host that sends late is not a silent driver.
      if (this.unanswered !== undefined) {
        if (this.unanswered >= DESKTOP_RULES.heartbeatMissedLimit) {
          this.close();
          return;
        }
        this.unanswered += 1;
      }
      this.pipe.write(`${JSON.stringify({ id: 0, op: 'ping', args: {} })}\n`);
    }, HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  request(
    operation: string,
    arguments_: Readonly<Record<string, unknown>>,
    timeoutMs: number,
  ): Promise<unknown> {
    if (this.closed) return Promise.reject(new Error('The desktop driver is gone'));
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.close();
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.pipe.write(`${JSON.stringify({ id, op: operation, args: arguments_ })}\n`);
    });
  }

  onClosed(listener: () => void): void {
    if (this.closed) listener();
    else this.closedListeners.push(listener);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.heartbeat);
    this.pipe.end();
    this.buffer = '';
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(new Error('The desktop driver is gone'));
    }
    this.pending.clear();
    for (const listener of this.closedListeners.splice(0)) listener();
  }

  private receive(text: string): void {
    if (this.closed) return;
    this.unanswered = 0;
    this.buffer += text;
    for (let end = this.buffer.indexOf('\n'); end >= 0; end = this.buffer.indexOf('\n')) {
      const line = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 1);
      if (!this.answer(line)) {
        this.close();
        return;
      }
    }
    if (this.buffer.length > MAX_REPLY_CHARACTERS) this.close();
  }

  /** Settles the request a line answers. False when the line is not a reply to anything asked. */
  private answer(line: string): boolean {
    if (line.length > MAX_REPLY_CHARACTERS) return false;
    let candidate: unknown;
    try {
      candidate = JSON.parse(line);
    } catch {
      return false;
    }
    const reply = driverReplySchema.safeParse(candidate);
    if (!reply.success) return false;
    // The answer to a ping.
    if (reply.data.id === 0) return reply.data.ok;
    const request = this.pending.get(reply.data.id);
    if (request === undefined) return false;
    this.pending.delete(reply.data.id);
    clearTimeout(request.timer);
    if (reply.data.ok) request.resolve(reply.data.result);
    else request.reject(driverRefusal(reply.data.code));
    return true;
  }
}

/** Connects to the driver of one container with `docker exec`, in that container and no other. */
export function openDesktopDriver(
  container: ContainerOwnershipReceipt,
  cwd: string,
): DesktopDriverChannel {
  const child = spawnFromPath(
    'docker',
    [
      'exec',
      '--interactive',
      desktopContainerIdSchema.parse(container.resourceId),
      ...DESKTOP_CONNECT_COMMAND,
    ],
    { cwd, env: inheritedEnvironment(process.env), shell: false, windowsHide: true },
  );
  const { stdin, stdout, stderr } = child;
  if (stdin === null || stdout === null) throw new Error('docker exec did not provide piped stdio');
  stdout.setEncoding('utf8');
  // Drained so a full pipe cannot block the driver; its text is untrusted and is not kept.
  stderr?.resume();
  return new DesktopDriverChannel({
    write: (line) => {
      if (stdin.writable) stdin.write(line);
    },
    onText: (listener) => {
      stdout.on('data', (chunk: string) => {
        listener(chunk);
      });
    },
    onEnd: (listener) => {
      child.once('error', listener);
      child.once('close', listener);
      stdin.on('error', listener);
    },
    end: () => {
      stdin.end();
      child.kill();
    },
  });
}
