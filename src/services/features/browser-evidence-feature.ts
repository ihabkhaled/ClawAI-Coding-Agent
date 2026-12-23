import { Buffer } from 'node:buffer';

import * as vscode from 'vscode';
import { z } from 'zod';

import {
  BROWSER_EVIDENCE_DAY_MS,
  DEFAULT_BROWSER_EVIDENCE_RETENTION_DAYS,
  MAX_BROWSER_EVIDENCE_REPORTS,
  MAX_BROWSER_EVIDENCE_RETENTION_DAYS,
} from '../../core/browser-evidence-report.constants';
import { selectedModelAcceptsImages } from '../../core/model-vision';
import { zeroRetentionPosture } from '../../core/zero-retention-posture';
import { BrowserEvidenceFiles } from '../../infrastructure/browser-evidence-files';
import { BROWSER_LIVE_PAGES } from '../../infrastructure/browser-live-pages.constants';
import { VscodeRuntimeBindingStore } from '../../infrastructure/vscode-runtime-binding-store';
import { protectOldFilesUntil, settleOldFiles } from '../browser-evidence-old-files';
import { BrowserEvidencePanel } from '../browser-evidence-panel';
import { BrowserEvidenceRecorder } from '../browser-evidence-recorder';
import { BrowserEvidenceStore } from '../browser-evidence-store';
import { BROWSER_EVIDENCE_TAP } from '../browser-evidence-tap.constants';
import { userSetting } from '../feature-settings';

import type {
  BrowserEvidenceIndex,
  BrowserEvidencePanelOptions,
} from '../browser-evidence-panel.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

const EXTRA_ID = 'browser-evidence';
const INDEX_KEY = 'clawAI.browserEvidence.index';
/** VS Code can stay open for days, so expiry is not left to the next start. */
const CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
/**
 * The first look at old files waits this long after start-up. It reads the disk and may
 * ask the user a question, and neither belongs in the seconds the editor is still starting.
 */
// invariant(timing): start-up ordering, not a limit; the work itself is unchanged.
const STARTUP_CLEANUP_DELAY_MS = 60_000;

const retentionDaysSchema = z.number().int().min(1).max(MAX_BROWSER_EVIDENCE_RETENTION_DAYS);
const indexSchema = z
  .array(z.object({ reportId: z.string().max(200), threadId: z.string().max(200) }).strict())
  .max(MAX_BROWSER_EVIDENCE_REPORTS);

function retentionDays(): number {
  return userSetting(
    'browserEvidence.retentionDays',
    retentionDaysSchema,
    DEFAULT_BROWSER_EVIDENCE_RETENTION_DAYS,
  );
}

/** The one question an update asks before it may delete what the user already had. */
function askAboutOldFiles(folder: string): () => PromiseLike<'keep' | 'delete' | undefined> {
  return async () => {
    const keep = vscode.l10n.t('Keep them');
    const remove = vscode.l10n.t('Delete them');
    const choice = await vscode.window.showInformationMessage(
      vscode.l10n.t(
        'ClawAI now deletes browser downloads and reports after {0} days. Older files are in {1}.',
        String(retentionDays()),
        folder,
      ),
      keep,
      remove,
    );
    if (choice === keep) return 'keep';
    return choice === remove ? 'delete' : undefined;
  };
}

function retentionMs(): number {
  return retentionDays() * BROWSER_EVIDENCE_DAY_MS;
}

function workspaceIndex(host: FeatureHost): BrowserEvidenceIndex {
  const { workspaceState } = host.context;
  return {
    read: () => {
      const parsed = indexSchema.safeParse(workspaceState.get(INDEX_KEY) ?? []);
      return parsed.success ? parsed.data : [];
    },
    write: async (entries) => {
      await workspaceState.update(INDEX_KEY, entries);
    },
  };
}

/** A comment goes out as an ordinary agent turn, under the approvals of any other. */
function turnStarter(host: FeatureHost): BrowserEvidencePanelOptions['prepareTurn'] {
  return (threadId, sessionId) => {
    const admission = host.coordinator.captureAdmission(threadId);
    return async ({ screenshot, text }) => {
      await host.coordinator.runAgent({
        admission,
        content: text,
        contextMode: 'none',
        sessionId,
        ...(screenshot === undefined
          ? {}
          : {
              attachments: [
                {
                  clientId: `browser-evidence:${screenshot.filename}`,
                  content: Buffer.from(screenshot.bytes).toString('base64'),
                  filename: screenshot.filename,
                  mimeType: 'image/png',
                  sizeBytes: screenshot.bytes.byteLength,
                },
              ],
            }),
      });
    };
  };
}

/** After a browser check, one report the user can read, comment on and send back. */
export const registerBrowserEvidence: RegisterFeature = (host) => {
  const store = new BrowserEvidenceStore({
    files: new BrowserEvidenceFiles(host.studio.browserArtifactRoot),
    retentionMs,
    protectUntil: () => protectOldFilesUntil(host.context.workspaceState),
  });
  const cleanup = async (): Promise<void> => {
    try {
      await store.cleanupExpired();
    } catch (error: unknown) {
      host.logger.warn(`Old browser evidence was not removed: ${String(error)}`);
    }
  };
  const panel = new BrowserEvidencePanel(store, {
    index: workspaceIndex(host),
    broadcast: (message) => host.chatView.postExtra(EXTRA_ID, message),
    attachesImages: () =>
      !zeroRetentionPosture.active() && selectedModelAcceptsImages(host.state.snapshot),
    prepareTurn: turnStarter(host),
  });
  const bindings = new VscodeRuntimeBindingStore(host.context.workspaceState);
  const recorder = new BrowserEvidenceRecorder(store, {
    latestPage: () => BROWSER_LIVE_PAGES.latest(),
    zeroRetention: () => zeroRetentionPosture.active(),
    threadFor: async (runId) => (await bindings.load(runId))?.threadId,
    ownerRun: (runId) => {
      const { activeRunId, runs } = host.state.snapshot.runtime;
      return runs[runId] === undefined ? (activeRunId ?? runId) : runId;
    },
    saved: async (report) => {
      await panel.saved(report);
      await cleanup();
    },
    warn: (message) => {
      host.logger.warn(message);
    },
  });
  const stopWatchingRuns = host.state.subscribe(({ runtime }) => {
    for (const runId of recorder.activeRuns()) {
      if (runtime.runs[runId]?.status !== 'running') void recorder.finish(runId);
    }
  });
  const stopWatchingRetention = zeroRetentionPosture.subscribe(({ active }) => {
    if (active) recorder.dropAll();
  });
  const timer = setInterval(() => void cleanup(), CLEANUP_INTERVAL_MS);
  const startup = setTimeout(() => {
    void settleOldFiles({
      memory: host.context.workspaceState,
      store,
      ask: askAboutOldFiles(host.studio.browserArtifactRoot),
    })
      .catch((error: unknown) => {
        host.logger.warn(`Old browser files were not looked at: ${String(error)}`);
      })
      .then(cleanup);
  }, STARTUP_CLEANUP_DELAY_MS);
  return [
    BROWSER_EVIDENCE_TAP.observe(recorder),
    host.chatView.extras.on(EXTRA_ID, (payload, source) => panel.handle(payload, source)),
    { dispose: stopWatchingRuns },
    { dispose: stopWatchingRetention },
    {
      dispose: () => {
        clearTimeout(startup);
        clearInterval(timer);
      },
    },
    recorder,
  ];
};
