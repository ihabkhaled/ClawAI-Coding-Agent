import { z } from 'zod';

import { INHERITED_ENVIRONMENT_KEYS } from '../inherited-environment.constants';

import {
  MCP_CREDENTIAL_AUTHORIZATION_HEADER,
  MCP_CREDENTIAL_HEADER_MAX_LENGTH,
  MCP_CREDENTIAL_HEADER_PATTERN,
  MCP_CREDENTIAL_PREFIX_PATTERN,
  MCP_CREDENTIAL_RESERVED_HEADER_PATTERN,
  MCP_CREDENTIAL_RESERVED_VARIABLE_PATTERN,
  MCP_CREDENTIAL_USERNAME_PATTERN,
  MCP_CREDENTIAL_VARIABLE_MAX_LENGTH,
  MCP_CREDENTIAL_VARIABLE_PATTERN,
} from './mcp-credential.constants';

const inheritedNames = new Set(INHERITED_ENVIRONMENT_KEYS.map((name) => name.toLowerCase()));

const headerNameSchema = z
  .string()
  .max(MCP_CREDENTIAL_HEADER_MAX_LENGTH)
  .regex(MCP_CREDENTIAL_HEADER_PATTERN)
  .refine(
    (name) =>
      name.toLowerCase() === MCP_CREDENTIAL_AUTHORIZATION_HEADER ||
      !MCP_CREDENTIAL_RESERVED_HEADER_PATTERN.test(name),
    'This header may not carry an MCP token',
  );

const variableNameSchema = z
  .string()
  .max(MCP_CREDENTIAL_VARIABLE_MAX_LENGTH)
  .regex(MCP_CREDENTIAL_VARIABLE_PATTERN)
  .refine(
    (name) =>
      !MCP_CREDENTIAL_RESERVED_VARIABLE_PATTERN.test(name) &&
      !inheritedNames.has(name.toLowerCase()),
    'This variable may not carry an MCP token',
  );

/** Strict on purpose: a `value` or `token` key makes the configuration invalid. */
export const mcpHttpCredentialSchema = z
  .object({
    placement: z.discriminatedUnion('in', [
      z.object({ in: z.literal('bearer') }).strict(),
      z
        .object({
          in: z.literal('basic'),
          username: z.string().regex(MCP_CREDENTIAL_USERNAME_PATTERN),
        })
        .strict(),
      z
        .object({
          in: z.literal('header'),
          name: headerNameSchema,
          prefix: z.string().regex(MCP_CREDENTIAL_PREFIX_PATTERN).optional(),
        })
        .strict(),
    ]),
  })
  .strict();

export const mcpStdioCredentialSchema = z
  .object({
    placement: z.object({ in: z.literal('env'), name: variableNameSchema }).strict(),
  })
  .strict();

/** False when `record` already holds `name` in any spelling: two values, one of them wrong. */
export function isFreeName(record: Readonly<Record<string, string>>, name: string): boolean {
  return !Object.keys(record).some((key) => key.toLowerCase() === name.toLowerCase());
}
