import { platform } from 'node:process';

import { expect } from '@playwright/test';

import type { Page } from '@playwright/test';

export interface MockBridge {
  messages: unknown[];
  state: unknown;
  send(message: unknown): void;
}

export const localModel = {
  contextTokens: 8192,
  displayName: 'Qwen 2.5 Coder 7B',
  id: 'ollama-qwen',
  isLocal: true,
  key: 'OLLAMA:qwen2.5-coder:7b',
  model: 'qwen2.5-coder:7b',
  provider: 'OLLAMA',
  source: 'ollama',
  supportsStreaming: true,
  supportsStructuredOutput: true,
  supportsTools: true,
  supportsVision: false,
};

export const cloudModel = {
  contextTokens: 128000,
  displayName: 'Claude Sonnet',
  id: 'anthropic-claude',
  isLocal: false,
  key: 'ANTHROPIC:claude-sonnet',
  model: 'claude-sonnet',
  provider: 'ANTHROPIC',
  source: 'connector',
  supportsStreaming: true,
  supportsStructuredOutput: true,
  supportsTools: true,
  supportsVision: true,
};

export function baseState() {
  return {
    agentRun: undefined,
    agentRuns: {},
    agentMode: 'AUTO',
    viewDensity: 'full',
    approvalRequest: undefined,
    questionRequest: undefined,
    findings: [],
    tasks: [],
    artifacts: [],
    organizationPolicy: undefined,
    backendCustomUrl: '',
    backendEnvironment: 'LOCAL',
    backendStatus: 'connected',
    backendUrl: 'https://claw.local',
    busy: false,
    connected: true,
    frontendCustomUrl: '',
    frontendEnvironment: 'LOCAL',
    frontendUrl: 'https://claw.local',
    effortMode: 'ULTRA',
    speedMode: '1X',
    contextReceipt: undefined,
    entitlements: undefined,
    generationQueue: {
      active: [],
      capacity: 2,
      pending: [],
    },
    history: [],
    lastError: undefined,
    models: [localModel],
    modelWarnings: [],
    permissionMode: 'ASK',
    routingMode: 'AUTO',
    selectedModel: '',
    usage: undefined,
    user: { email: 'developer@claw.local', id: 'user-1' },
    workspaceReadiness: {
      hasActiveFile: false,
      hasSelection: false,
      hasWorkspace: true,
      trusted: true,
      workspaceName: 'ClawAI',
    },
    workspaceScope: {
      folders: [{ key: 'workspace-key', name: 'ClawAI' }],
      selectedFolderKey: 'workspace-key',
      selectedFolderName: 'ClawAI',
    },
  };
}

export async function expectWindowsScreenshot(page: Page, name: string): Promise<void> {
  // The stored pictures are Windows Chromium pictures; other engines draw text differently.
  if (platform === 'win32' && page.context().browser()?.browserType().name() === 'chromium') {
    await expect(page).toHaveScreenshot(name);
  }
}

export async function sendState(page: Page, patch: Record<string, unknown> = {}): Promise<void> {
  await page.evaluate(
    (state) => {
      window.__clawMock.send({ type: 'state', state });
    },
    Object.assign(baseState(), patch),
  );
}

/** Opens the add menu and its "More options", whatever is open already. */
export async function openMoreOptions(page: Page): Promise<void> {
  if ((await page.locator('#moreSettings').getAttribute('open')) === null) {
    await page.locator('#moreSettingsSummary').click();
  }
  if ((await page.locator('#moreOptions').getAttribute('open')) === null) {
    await page.locator('#moreOptions > summary').click();
  }
}
