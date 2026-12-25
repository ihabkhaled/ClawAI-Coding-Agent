import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/*
 * The proof that nothing new uses the old chat engine (V1, `POST /chat-messages`),
 * and the list of what still does. A file leaves this list when its caller moves
 * to Runtime V2; when the list is empty the old engine can be deleted, and any
 * new caller fails here. Do not add a line to make this pass: use Runtime V2
 * (docs/plans/2026-11-29-legacy-chat-retirement-checklist.md).
 */
const REMAINING: Readonly<Record<string, string>> = {
  'backend/backend-client.ts': 'the request itself',
  'services/agent-run-chat-retry.ts': 'the reviewed edit plan: server too old or switch off',
  'services/backend-media-creation.ts': 'media creation: needs the server',
  'services/chat-participant-service.ts': '@clawai when V2 cannot carry the turn',
  'services/backend-advisor.ts': 'advisor: needs a run with no tools',
  'services/chat-service.ts': 'the older chat path itself',
  'services/conversation-compaction.ts': 'conversation summary: needs a run with no tools',
  'services/model-helper.ts': 'one bounded question per panel feature: needs a run with no tools',
  'services/prompt-execution-service.ts': 'panel send and read-only commands when V2 cannot',
  'services/session-handoff.ts': 'hand-off note: server too old or switch off',
  'services/streamed-answer.ts': 'the shared helper answer: needs a run with no tools',
  'sdk/media-creation-http.ts': 'SDK media creation: needs the server',
  'sdk/vision-port-http.ts':
    'SDK image reading: the fallback, and the default until `vision.runtimeV2` is on',
};

/** A send on the old engine: its client call, its chat service, or its route posted by hand. */
const OLD_ENGINE_SEND = [
  /\.sendMessage\(/u,
  /\bchat\.send\(/u,
  /['`]\/chat-messages['`]/u,
  // The older path wrapped in a helper: a caller of these sends on it too.
  /\bnew ChatService\([^;]*?\)\.send\(/u,
  /(?<!function )\bstreamedAnswer\(/u,
];

const SOURCE = join(process.cwd(), 'src');

function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

function callers(): string[] {
  return sources(SOURCE)
    .filter((path) => {
      const code = readFileSync(path, 'utf8')
        .replaceAll(/\/\*[\s\S]*?\*\//gu, '')
        .replaceAll(/^\s*\/\/.*$/gmu, '');
      return OLD_ENGINE_SEND.some((pattern) => pattern.test(code));
    })
    .map((path) => path.slice(SOURCE.length + 1).replaceAll('\\', '/'))
    .sort();
}

describe('who still uses the old chat engine', () => {
  it('is exactly the recorded list: nothing new, and nothing left on it that has moved', () => {
    expect(callers()).toEqual(Object.keys(REMAINING).sort());
  });
});
