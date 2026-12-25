import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * Whether a desktop is still running, asked of the operating system and not of the engine. Only
 * for the isolated lane, where the engine's containers are processes of this machine.
 */
export function firstProcessOf(containerId: string): string {
  const pid = execFileSync('docker', ['inspect', '--format', '{{.State.Pid}}', containerId], {
    encoding: 'utf8',
  }).trim();
  // A stopped container reads as 0, which would later count as "ended" without measuring anything.
  if (pid === '0') throw new Error('The desktop container has no running process to watch');
  return pid;
}

/**
 * True once that process has ended. It is the first one of its PID namespace, and the kernel ends
 * it only after it has killed every other process in there: nothing can type any more.
 */
export function processEnded(pid: string): boolean {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    return stat.slice(stat.lastIndexOf(')') + 2).startsWith('Z');
  } catch {
    return true;
  }
}
