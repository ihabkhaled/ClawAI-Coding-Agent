import * as vscode from 'vscode';

import { findingIdentity } from '../core/findings';

import type { Finding, FindingSeverity } from '../core/findings';
import type { ReviewProblemsPort } from '../services/review-my-changes-service.types';
import type { ReviewProblemsUriResolver } from './review-problems-publisher.types';

const severityToDiagnosticSeverity: Record<FindingSeverity, vscode.DiagnosticSeverity> = {
  critical: vscode.DiagnosticSeverity.Error,
  high: vscode.DiagnosticSeverity.Error,
  medium: vscode.DiagnosticSeverity.Warning,
  low: vscode.DiagnosticSeverity.Information,
  info: vscode.DiagnosticSeverity.Hint,
};

function toDiagnostic(finding: Finding): vscode.Diagnostic {
  const line = Math.max(0, (finding.line ?? 1) - 1);
  const range = new vscode.Range(line, 0, line, Number.MAX_SAFE_INTEGER);
  const diagnostic = new vscode.Diagnostic(
    range,
    `${finding.title}: ${finding.detail}`,
    severityToDiagnosticSeverity[finding.severity],
  );
  diagnostic.source = 'ClawAI review';
  // Carries the identity `dismiss` looks up — the Problems panel shows the
  // message, but a command needs something stable to find the one finding
  // the user acted on among everything this feature has published.
  diagnostic.code = findingIdentity(finding);
  return diagnostic;
}

/**
 * The one place this feature's findings touch `vscode.Diagnostic`.
 *
 * A `DiagnosticCollection` is keyed by URI and replaces a file's diagnostics
 * wholesale on every `set`, with no per-diagnostic removal of its own — so
 * dismissing one finding means keeping every finding this feature has
 * published, by identity, and republishing the file it belonged to without
 * it. That bookkeeping is this class's reason to exist; everything else is a
 * direct translation of a `Finding` into what the Problems panel already
 * knows how to show.
 */
export class ReviewProblemsPublisher implements ReviewProblemsPort, vscode.Disposable {
  private readonly collection: vscode.DiagnosticCollection;
  private readonly byPath = new Map<string, Map<string, Finding>>();

  constructor(private readonly uris: ReviewProblemsUriResolver) {
    this.collection = vscode.languages.createDiagnosticCollection('clawAI.reviewMyChanges');
  }

  publish(findings: readonly Finding[]): void {
    for (const finding of findings) {
      const byIdentity = this.byPath.get(finding.path) ?? new Map<string, Finding>();
      byIdentity.set(findingIdentity(finding), finding);
      this.byPath.set(finding.path, byIdentity);
    }
    for (const path of new Set(findings.map((finding) => finding.path))) this.republish(path);
  }

  dismiss(findingKey: string): void {
    for (const [path, byIdentity] of this.byPath) {
      if (!byIdentity.delete(findingKey)) continue;
      this.republish(path);
      return;
    }
  }

  clear(): void {
    this.byPath.clear();
    this.collection.clear();
  }

  dispose(): void {
    this.collection.dispose();
  }

  private republish(path: string): void {
    const byIdentity = this.byPath.get(path);
    const uri = this.uris.resolve(path);
    if (byIdentity === undefined || byIdentity.size === 0) {
      this.collection.delete(uri);
      return;
    }
    this.collection.set(uri, [...byIdentity.values()].map(toDiagnostic));
  }
}
