import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { env } from 'node:process';

/**
 * Tests must never read or write the person's own command-line state: a mark
 * kept there by one test run decided what a later one was allowed to do.
 */
env.CLAW_STATE_DIR ??= mkdtempSync(path.join(tmpdir(), 'claw-test-state-'));
