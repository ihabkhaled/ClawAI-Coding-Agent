import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export interface Executed {
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs a program with no shell; MSYS path conversion is off so `/etc/...` reaches the container. */
export async function execute(program: string, args: readonly string[]): Promise<Executed> {
  const { stdout, stderr } = await run(program, [...args], {
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
    timeout: 200_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  return { stdout, stderr };
}

export async function dockerAvailable(): Promise<boolean> {
  try {
    await execute('docker', ['version', '--format', '{{.Server.Version}}']);
    return true;
  } catch {
    return false;
  }
}
