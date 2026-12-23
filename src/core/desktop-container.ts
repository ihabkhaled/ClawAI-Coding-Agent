import { z } from 'zod';

import { DESKTOP_RULES } from './desktop-screen.constants';

const USER = `${String(DESKTOP_RULES.uid)}:${String(DESKTOP_RULES.uid)}`;
const PIDS_LIMIT = 256;
const MEMORY = '2g';
const OWNED = `uid=${String(DESKTOP_RULES.uid)},gid=${String(DESKTOP_RULES.uid)},mode=0700`;
const DRIVER_PATH = '/opt/clawai/desktop_driver.py';
const PYTHON = '/usr/bin/python3';

/** Run inside the container: relays the host's stdio to the driver, which takes one connection. */
export const DESKTOP_CONNECT_COMMAND: readonly string[] = [PYTHON, '-I', DRIVER_PATH, 'connect'];

export const desktopImageIdSchema = z.string().regex(/^sha256:[a-f0-9]{64}$/u);
export const desktopContainerIdSchema = z.string().regex(/^[a-f0-9]{64}$/u);
/** An image reference, never something the engine could read as an option. */
export const desktopImageNameSchema = z
  .string()
  .max(300)
  .regex(/^[a-z0-9][A-Za-z0-9._:/@-]*$/u);

/**
 * The hardening of ADR 0010. There is no parameter for any of it: no network, no
 * published port, no mount, no device, no capability, a read-only root, a fixed
 * unprivileged user and bounded resources, for every desktop container there is.
 */
export const DESKTOP_HARDENING_ARGUMENTS: readonly string[] = [
  '--rm',
  '--init',
  '--pull=never',
  '--network=none',
  `--user=${USER}`,
  '--read-only',
  '--cap-drop=ALL',
  '--security-opt=no-new-privileges',
  '--ipc=private',
  `--pids-limit=${String(PIDS_LIMIT)}`,
  `--memory=${MEMORY}`,
  `--memory-swap=${MEMORY}`,
  '--cpus=2',
  '--shm-size=256m',
  '--tmpfs=/tmp:rw,nosuid,nodev,noexec,size=256m,mode=1777',
  `--tmpfs=/run/clawai:rw,nosuid,nodev,noexec,size=8m,${OWNED}`,
  `--tmpfs=/home/desktop:rw,nosuid,nodev,noexec,size=256m,${OWNED}`,
  '--log-driver=none',
  '--no-healthcheck',
  '--stop-timeout=1',
  '--hostname=desktop',
  `--entrypoint=${PYTHON}`,
];

/** `docker run` for one desktop. The image is its content id, so it is the one consented to. */
export function desktopRunArguments(
  name: string,
  labels: Readonly<Record<string, string>>,
  imageId: string,
): string[] {
  return [
    'run',
    '--detach',
    '--name',
    name,
    ...Object.entries(labels).flatMap(([key, value]) => ['--label', `${key}=${value}`]),
    ...DESKTOP_HARDENING_ARGUMENTS,
    desktopImageIdSchema.parse(imageId),
    '-I',
    DRIVER_PATH,
    'serve',
  ];
}

const emptyList = z.array(z.unknown()).length(0).nullish();
const emptyRecord = z
  .record(z.string(), z.unknown())
  .refine((value) => Object.keys(value).length === 0);

const hostConfigSchema = z
  .object({
    Privileged: z.literal(false),
    NetworkMode: z.literal('none'),
    ReadonlyRootfs: z.literal(true),
    PublishAllPorts: z.literal(false),
    AutoRemove: z.literal(true),
    IpcMode: z.literal('private'),
    PidMode: z.literal(''),
    UTSMode: z.literal(''),
    PidsLimit: z.number().int().min(1).max(PIDS_LIMIT),
    Memory: z.number().int().min(1),
    CapDrop: z.array(z.string()).refine((value) => value.includes('ALL')),
    CapAdd: emptyList,
    Binds: emptyList,
    Mounts: emptyList,
    VolumesFrom: emptyList,
    Devices: emptyList,
    PortBindings: emptyRecord.nullish(),
    SecurityOpt: z
      .array(z.string())
      .refine((value) => value.some((option) => option.startsWith('no-new-privileges')))
      .refine((value) => !value.some((option) => /unconfined|disable|[:=]false/u.test(option))),
  })
  .loose();

/** Makes `docker inspect` print the user, a space, and the host settings. */
export const DESKTOP_INSPECT_FORMAT = '{{json .Config.User}} {{json .HostConfig}}';

/**
 * What is wrong with a started container, read back from the engine, or undefined.
 * The flags are asked for above; this is what proves the engine applied them.
 */
export function desktopContainerIssue(inspected: string): string | undefined {
  const text = inspected.trim();
  const split = text.indexOf(' ');
  if (split < 0 || text.slice(0, split) !== JSON.stringify(USER)) return 'User';
  let candidate: unknown;
  try {
    candidate = JSON.parse(text.slice(split + 1));
  } catch {
    return 'unreadable';
  }
  const parsed = hostConfigSchema.safeParse(candidate);
  return parsed.success ? undefined : String(parsed.error.issues[0]?.path[0] ?? 'HostConfig');
}
