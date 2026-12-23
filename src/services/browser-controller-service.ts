import { randomUUID } from 'node:crypto';

import {
  browserOperationSchema,
  browserOrigin,
  isOriginAllowed,
  BrowserTakeoverState,
  type BrowserEvidence,
  type BrowserOperation,
  type BrowserScope,
} from '../core/browser-operation';
import { redactText } from '../core/redaction';
import { isLocalHost } from '../sdk/browser-tool-url';

export interface BrowserDriverResult {
  readonly origin?: string;
  readonly viewport?: { readonly width: number; readonly height: number };
  readonly artifactPath?: string;
  readonly artifactHash?: string;
  readonly consoleFailures: readonly string[];
  readonly networkFailures: readonly string[];
  readonly accessibilityViolations: number;
  readonly structured: Readonly<Record<string, unknown>>;
}

export interface BrowserDriverPort {
  execute(
    operation: BrowserOperation,
    scope: BrowserScope,
    signal?: AbortSignal,
  ): Promise<BrowserDriverResult>;
  disposeSession(sessionId: string): Promise<void>;
}

export interface BrowserNavigationApprovalPort {
  approveOrigin(origin: string, signal?: AbortSignal): Promise<boolean>;
}

export interface BrowserControllerResult {
  readonly evidence: BrowserEvidence;
  readonly structured: Readonly<Record<string, unknown>>;
}

export class BrowserControllerService {
  private readonly takeover = new Map<string, BrowserTakeoverState>();
  /** Local origins the user approved, per session, so the browser guard lets them load. */
  private readonly approvedLocal = new Map<string, Set<string>>();
  /** Where each page was after its last operation, per session, for approval cards. */
  private readonly pageOrigins = new Map<string, Map<string, string>>();

  constructor(
    private readonly driver: BrowserDriverPort,
    private readonly scope: () => BrowserScope,
    private readonly approval: BrowserNavigationApprovalPort,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** The origin a page was last seen on. Undefined when it is not known. */
  pageOrigin(sessionId: string, pageId?: string): string | undefined {
    return this.pageOrigins.get(sessionId)?.get(pageId ?? '');
  }

  private rememberPage(operation: BrowserOperation, origin: string | undefined): void {
    const pages = this.pageOrigins.get(operation.sessionId) ?? new Map<string, string>();
    this.pageOrigins.set(operation.sessionId, pages);
    if (origin === undefined) pages.delete(operation.pageId ?? '');
    else pages.set(operation.pageId ?? '', origin);
  }

  async execute(candidate: unknown, signal?: AbortSignal): Promise<BrowserControllerResult> {
    const operation = browserOperationSchema.parse(candidate);
    const takeover = this.takeover.get(operation.sessionId) ?? new BrowserTakeoverState();
    this.takeover.set(operation.sessionId, takeover);
    if (operation.operation === 'takeover') {
      takeover.takeOver();
      return this.stateResult(operation, 'user');
    }
    if (operation.operation === 'return-control') {
      takeover.returnControl();
      return this.stateResult(operation, 'agent');
    }
    takeover.assertAgentControl();
    const scope = this.scope();
    if (operation.operation === 'download' && !scope.allowDownloads) {
      throw new Error('Browser downloads are disabled by the active scope');
    }
    await this.authorizeNavigation(operation, signal);
    signal?.throwIfAborted();
    const result = await this.driver.execute(
      operation,
      this.reachable(operation.sessionId, scope),
      signal,
    );
    this.rememberPage(operation, result.origin);
    const evidence: BrowserEvidence = {
      evidenceId: `browser-evidence:${randomUUID()}`,
      timestamp: this.now().toISOString(),
      operation: operation.operation,
      ...(result.origin === undefined ? {} : { origin: result.origin }),
      ...(result.viewport === undefined ? {} : { viewport: result.viewport }),
      ...(result.artifactPath === undefined ? {} : { artifactPath: result.artifactPath }),
      ...(result.artifactHash === undefined ? {} : { artifactHash: result.artifactHash }),
      consoleFailures: result.consoleFailures.map(redactText),
      networkFailures: result.networkFailures.map(redactText),
      accessibilityViolations: result.accessibilityViolations,
      redactionApplied: true,
    };
    if (operation.operation === 'close') {
      this.takeover.delete(operation.sessionId);
      this.approvedLocal.delete(operation.sessionId);
      this.pageOrigins.delete(operation.sessionId);
    }
    return { evidence, structured: result.structured };
  }

  private async authorizeNavigation(
    operation: BrowserOperation,
    signal?: AbortSignal,
  ): Promise<void> {
    if (operation.operation !== 'navigate' || operation.url === undefined) return;
    const scope = this.scope();
    const origin = browserOrigin(operation.url);
    if (isOriginAllowed(operation.url, scope) && this.canLoad(operation.sessionId, origin, scope))
      return;
    if (
      !scope.allowExternalNavigationWithApproval ||
      !(await this.approval.approveOrigin(origin, signal))
    ) {
      throw new Error('Browser navigation origin is outside the approved scope');
    }
    this.rememberLocal(operation.sessionId, origin);
  }

  /**
   * A local address that only the workspace listed still needs the user's yes:
   * the list that opens private addresses never comes from a repository.
   */
  private canLoad(sessionId: string, origin: string, scope: BrowserScope): boolean {
    return (
      !isLocalHost(new URL(origin).hostname) ||
      this.reachable(sessionId, scope).privateOrigins.includes(origin)
    );
  }

  /**
   * Only an address that is local as written is kept. A public name needs no
   * entry, and listing one would let it point inside the network later.
   */
  private rememberLocal(sessionId: string, origin: string): void {
    if (!isLocalHost(new URL(origin).hostname)) return;
    const known = this.approvedLocal.get(sessionId) ?? new Set<string>();
    this.approvedLocal.set(sessionId, known.add(origin));
  }

  private reachable(sessionId: string, scope: BrowserScope): BrowserScope {
    const approved = this.approvedLocal.get(sessionId);
    return approved === undefined
      ? scope
      : {
          ...scope,
          allowedOrigins: [...new Set([...scope.allowedOrigins, ...approved])],
          privateOrigins: [...scope.privateOrigins, ...approved],
        };
  }

  private stateResult(
    operation: BrowserOperation,
    owner: 'agent' | 'user',
  ): BrowserControllerResult {
    return {
      evidence: {
        evidenceId: `browser-evidence:${randomUUID()}`,
        timestamp: this.now().toISOString(),
        operation: operation.operation,
        consoleFailures: [],
        networkFailures: [],
        accessibilityViolations: 0,
        redactionApplied: false,
      },
      structured: { owner },
    };
  }
}
