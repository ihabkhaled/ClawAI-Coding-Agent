import { Buffer } from 'node:buffer';
import path from 'node:path';

import { z } from 'zod';

import {
  SSH_DEFAULT_PORT,
  SSH_HOST_ALIAS_PATTERN,
  SSH_HOST_KEY_PATTERN,
  SSH_HOSTNAME_PATTERN,
  SSH_IPV6_PATTERN,
  SSH_MAX_HOSTS,
  SSH_SERVICE_PATTERN,
  SSH_UNSAFE_PATH_PATTERN,
  SSH_USER_PATTERN,
} from './ssh-read.constants';

import type { SshInventory } from './ssh-read.types';

/** A public key blob starts with its own type name, length first. */
function isHostKey(line: string): boolean {
  const match = SSH_HOST_KEY_PATTERN.exec(line);
  if (match === null) return false;
  const [, type = '', encoded = ''] = match;
  const blob = Buffer.from(encoded, 'base64');
  if (blob.length < 4 + type.length || blob.readUInt32BE(0) !== type.length) return false;
  return blob.toString('latin1', 4, 4 + type.length) === type;
}

function isSafeKeyPath(value: string): boolean {
  return path.isAbsolute(value) && !SSH_UNSAFE_PATH_PATTERN.test(value);
}

const hostSchema = z
  .object({
    name: z.string().regex(SSH_HOST_ALIAS_PATTERN),
    hostname: z
      .string()
      .max(253)
      .refine((value) => SSH_HOSTNAME_PATTERN.test(value) || SSH_IPV6_PATTERN.test(value)),
    port: z.number().int().min(1).max(65_535).default(SSH_DEFAULT_PORT),
    user: z.string().regex(SSH_USER_PATTERN),
    identityFile: z.string().min(1).max(1_024).refine(isSafeKeyPath),
    hostKeys: z.array(z.string().max(2_100).refine(isHostKey)).min(1).max(4),
    services: z.array(z.string().regex(SSH_SERVICE_PATTERN)).max(64).default([]),
  })
  .strict();

const inventorySchema = z
  .object({
    version: z.literal(1),
    enabled: z.boolean(),
    hosts: z.array(hostSchema).max(SSH_MAX_HOSTS),
  })
  .strict()
  .refine((value) => new Set(value.hosts.map((host) => host.name)).size === value.hosts.length, {
    error: 'Host names must be unique',
    path: ['hosts'],
  });

/**
 * The inventory, or a refusal naming the fields that are wrong. Values are not
 * echoed: the message reaches the model.
 */
export function parseSshInventory(text: string): SshInventory {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('The SSH host inventory is not valid JSON.');
  }
  const parsed = inventorySchema.safeParse(json);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).slice(0, 8);
    throw new Error(`The SSH host inventory is invalid at: ${fields.join(', ')}`);
  }
  return { enabled: parsed.data.enabled, hosts: parsed.data.hosts };
}
