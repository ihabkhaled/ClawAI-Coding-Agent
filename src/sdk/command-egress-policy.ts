import { hasDomainRules } from '../core/command-sandbox-egress';

import { egressDecision } from './browser-egress-policy';
import { normalizedHost } from './browser-tool-url';
import { canonicalIp } from './http-address';
import { parseHostRules } from './http-host-rules';
import { HTTP_DEFAULT_PORTS } from './http-tool.constants';

import type { CommandSandboxSettings } from '../core/command-sandbox.types';
import type {
  BrowserEgressDecision,
  BrowserEgressTarget,
  BrowserResolver,
} from './browser-egress.types';
import type { CommandEgressRules } from './command-egress.types';
import type { HttpHostRule } from './http-tool.types';

const ANY_HOST = '*';
const WEB_PORTS: readonly number[] = Object.values(HTTP_DEFAULT_PORTS);

/**
 * The domain rules, or the sentence naming the one that is wrong.
 *
 * A wrong rule refuses everything rather than being skipped: a deny rule that
 * silently does nothing is worse than a command with no network.
 */
export function parseCommandEgressRules(
  settings: CommandSandboxSettings,
): CommandEgressRules | string {
  if (!hasDomainRules(settings)) return 'The sandbox has no network.';
  const allowed = settings.allowedHosts;
  const denied = settings.deniedHosts ?? [];
  const named = (entry: string): boolean => entry.trim() !== ANY_HOST;
  const allow = parseHostRules(allowed.filter(named));
  if (typeof allow === 'string') return `Allowed hosts are not usable. ${allow}`;
  const deny = parseHostRules(denied.filter(named));
  if (typeof deny === 'string') return `Denied hosts are not usable. ${deny}`;
  return {
    anyPublic: allowed.length === 0 || !allowed.every(named),
    allow,
    denyAll: !denied.every(named),
    deny,
  };
}

function names(rule: HttpHostRule, host: string): boolean {
  if (rule.kind === 'ip') return canonicalIp(host) === rule.host;
  const name = normalizedHost(rule.host);
  return rule.kind === 'wildcard' ? host.endsWith(`.${name}`) : host === name;
}

function admits(rule: HttpHostRule, host: string, port: number): boolean {
  const portAllowed = rule.port === undefined ? WEB_PORTS.includes(port) : rule.port === port;
  return portAllowed && names(rule, host);
}

/** Broader than `admits` on purpose: a denied name covers its subdomains, and no port means every port. */
function denies(rule: HttpHostRule, host: string, port: number): boolean {
  if (rule.port !== undefined && rule.port !== port) return false;
  return (
    names(rule, host) || (rule.kind === 'name' && host.endsWith(`.${normalizedHost(rule.host)}`))
  );
}

function isAllowed(rules: CommandEgressRules, host: string, port: number): boolean {
  return (
    (rules.anyPublic && WEB_PORTS.includes(port)) ||
    rules.allow.some((rule) => admits(rule, host, port))
  );
}

/**
 * Where a sandboxed command may connect.
 *
 * Deny wins, then the allow list, then the address table every other network
 * tool uses. No allow rule reaches that last check, so a private, loopback or
 * metadata address is refused even when it is listed, and so is a listed name
 * that resolves to one. The address that was judged is the one dialled.
 */
export async function commandEgressDecision(
  target: BrowserEgressTarget,
  rules: CommandEgressRules | string,
  resolve: BrowserResolver,
): Promise<BrowserEgressDecision> {
  if (typeof rules === 'string') return { refused: rules };
  const host = normalizedHost(target.host);
  const { port } = target;
  if (rules.denyAll || rules.deny.some((rule) => denies(rule, host, port)))
    return { refused: `${host} is one of the denied hosts` };
  if (!isAllowed(rules, host, port))
    return { refused: `${host} on port ${String(port)} is not one of the allowed hosts` };
  const decision = await egressDecision(target, [], resolve);
  if ('refused' in decision)
    return {
      refused: decision.refused.includes('did not resolve')
        ? decision.refused
        : `${host} is a private, local or reserved address, which no rule can open`,
    };
  if (rules.deny.some((rule) => rule.kind === 'ip' && denies(rule, decision.address, port)))
    return { refused: `${host} resolves to ${decision.address}, which is one of the denied hosts` };
  return decision;
}
