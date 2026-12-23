import { redactText } from '../core/redaction';

import { contractProblems } from './contract-check';
import {
  CONTRACT_BODY_PREVIEW_CHARS,
  CONTRACT_CANCELLED_MESSAGE,
  CONTRACT_DEFAULT_REQUESTS,
  CONTRACT_DEFAULT_TOTAL_MS,
  CONTRACT_MAX_BODY_BYTES,
  CONTRACT_MAX_REQUESTS,
  CONTRACT_MAX_TOTAL_MS,
  CONTRACT_NOTE,
  CONTRACT_OFF_MESSAGE,
  CONTRACT_REQUEST_TIMEOUT_MS,
  CONTRACT_SAFE_METHODS,
} from './contract-tool.constants';
import { record } from './contract-values';
import { HTTP_MAX_BODY_CHARS, HTTP_METHODS } from './http-tool.constants';

import type {
  ContractBudget,
  ContractCollection,
  ContractOperation,
  ContractOutcome,
  ContractReport,
  ContractResult,
  ContractRunOptions,
  ContractStepOutcome,
} from './contract-tool.types';

function urlOf(operation: ContractOperation, base: string | undefined): URL | undefined {
  const { target } = operation;
  const absolute = /^[a-z][a-z0-9+.-]*:\/\//iu.test(target);
  if (!absolute && base === undefined) return undefined;
  // Joined as text, so a path such as `//other.host` stays a path.
  const joined = absolute
    ? target
    : `${(base ?? '').replace(/\/$/u, '')}/${target.replace(/^\/+/u, '')}`;
  try {
    return new URL(joined);
  } catch {
    return undefined;
  }
}

/** Paths are joined as text, so a query or fragment would swallow or drop them. */
function joinableBase(base: string | undefined): string | undefined {
  if (base !== undefined && /[?#]/u.test(base)) {
    throw new Error('The base URL to check must not carry a query or fragment.');
  }
  return base;
}

/** The URL as it is reported: no query, no credentials. */
function shownUrl(url: URL | undefined): string {
  return url === undefined ? '' : redactText(`${url.origin}${url.pathname}`);
}

function ended(
  operation: ContractOperation,
  url: URL | undefined,
  outcome: ContractOutcome,
  problems: readonly string[],
): ContractResult {
  return {
    name: redactText(operation.name),
    method: operation.method,
    url: shownUrl(url),
    outcome,
    problems: problems.map((problem) => redactText(problem)),
  };
}

/** The reason an operation is not sent, or undefined when it may be. */
async function blocked(
  operation: ContractOperation,
  url: URL,
  options: ContractRunOptions,
): Promise<string | undefined> {
  if (operation.unresolved !== undefined) return operation.unresolved;
  if (!HTTP_METHODS.includes(operation.method)) return 'The method is not supported.';
  if (Buffer.byteLength(operation.body ?? '') > CONTRACT_MAX_BODY_BYTES) {
    return 'The request body is too large.';
  }
  if (CONTRACT_SAFE_METHODS.includes(operation.method)) return undefined;
  const approved = await options.approve?.({
    method: operation.method,
    url: redactText(url.href),
    bodyPreview:
      operation.body === undefined
        ? undefined
        : redactText(operation.body).slice(0, CONTRACT_BODY_PREVIEW_CHARS),
  });
  return approved === true ? undefined : 'Changes data and was not approved.';
}

function cancelled(options: ContractRunOptions): boolean {
  return options.signal?.aborted === true;
}

async function skip(
  operation: ContractOperation,
  url: URL | undefined,
  options: ContractRunOptions,
): Promise<string | undefined> {
  if (url === undefined) return operation.unresolved ?? 'No usable URL.';
  return blocked(operation, url, options);
}

async function send(
  operation: ContractOperation,
  url: URL,
  options: ContractRunOptions,
  timeoutMs: number,
): Promise<ContractResult> {
  const safe = CONTRACT_SAFE_METHODS.includes(operation.method);
  try {
    const response = record(
      await options.http.execute(
        {
          method: operation.method,
          url: url.href,
          headers: operation.headers,
          ...(safe || operation.body === undefined ? {} : { body: operation.body }),
          followRedirects: false,
          maxBodyChars: HTTP_MAX_BODY_CHARS,
          timeoutMs,
        },
        options.signal,
      ),
    );
    // A request cut off by the cancellation says nothing about the API.
    if (cancelled(options) && typeof response.status !== 'number') {
      return ended(operation, url, 'cancelled', [CONTRACT_CANCELLED_MESSAGE]);
    }
    const problems = contractProblems(operation, response);
    return {
      ...ended(operation, url, problems.length === 0 ? 'passed' : 'failed', problems),
      ...(typeof response.status === 'number' ? { status: response.status } : {}),
      ...(typeof response.durationMs === 'number' ? { durationMs: response.durationMs } : {}),
    };
  } catch (error) {
    if (cancelled(options)) {
      return ended(operation, url, 'cancelled', [CONTRACT_CANCELLED_MESSAGE]);
    }
    // The guarded tool throws when it refuses a host, an address or an argument.
    const reason = error instanceof Error ? error.message : 'The request was refused.';
    return ended(operation, url, 'refused', [reason]);
  }
}

function bounded(value: number | undefined, fallback: number, ceiling: number): number {
  return value === undefined || !Number.isFinite(value)
    ? fallback
    : Math.min(Math.max(Math.trunc(value), 0), ceiling);
}

function report(
  collection: ContractCollection,
  results: readonly ContractResult[],
  stopped: boolean,
): ContractReport {
  const count = (outcome: ContractOutcome): number =>
    results.filter((result) => result.outcome === outcome).length;
  const passed = count('passed');
  const unread = collection.unread.map((name) => redactText(name));
  // A request cut off in flight was not checked, so it is not run rather than failed.
  const reached = results.length - count('cancelled');
  const notRun = collection.operations.length - reached + collection.omitted + unread.length;
  return {
    // Nothing checked is not a pass, and neither is anything left unrun.
    ok: !stopped && notRun === 0 && passed > 0 && passed === results.length,
    cancelled: stopped,
    passed,
    failed: count('failed'),
    skipped: count('skipped'),
    refused: count('refused'),
    notRun,
    unread,
    results,
    note: CONTRACT_NOTE,
  };
}

/** One operation's share of the run: stop, or send/skip it and keep going. */
async function step(
  operation: ContractOperation,
  base: string | undefined,
  options: ContractRunOptions,
  budget: ContractBudget,
): Promise<ContractStepOutcome> {
  if (budget.sent >= budget.limit || budget.deadline - budget.now() < 100 || cancelled(options)) {
    return { action: 'break' };
  }
  const url = urlOf(operation, base);
  const skipped = await skip(operation, url, options);
  // An approval may have been answered by the cancellation itself.
  if (cancelled(options)) return { action: 'break' };
  if (url === undefined || skipped !== undefined) {
    return {
      action: 'push',
      result: ended(operation, url, 'skipped', [skipped ?? 'No usable URL.']),
    };
  }
  // The approval may have taken a while.
  const left = budget.deadline - budget.now();
  if (left < 100) return { action: 'break' };
  budget.sent += 1;
  const timeoutMs = Math.min(CONTRACT_REQUEST_TIMEOUT_MS, Math.trunc(left));
  return { action: 'push', result: await send(operation, url, options, timeoutMs) };
}

/**
 * Checks each imported operation against what the file documents, one at a time,
 * through the guarded HTTP tool. GET and HEAD are sent; anything else only with
 * an approval per request. No credential is added to a request.
 */
export async function runContract(
  collection: ContractCollection,
  options: ContractRunOptions,
): Promise<ContractReport> {
  if (!options.enabled) throw new Error(CONTRACT_OFF_MESSAGE);
  const base = joinableBase(options.baseUrl ?? collection.baseUrl);
  const now = options.now ?? Date.now;
  const budget: ContractBudget = {
    limit: bounded(options.maxRequests, CONTRACT_DEFAULT_REQUESTS, CONTRACT_MAX_REQUESTS),
    deadline:
      now() + bounded(options.totalTimeoutMs, CONTRACT_DEFAULT_TOTAL_MS, CONTRACT_MAX_TOTAL_MS),
    now,
    sent: 0,
  };
  const results: ContractResult[] = [];
  for (const operation of collection.operations) {
    const outcome = await step(operation, base, options, budget);
    if (outcome.action === 'break') break;
    results.push(outcome.result);
  }
  return report(collection, results, cancelled(options));
}
