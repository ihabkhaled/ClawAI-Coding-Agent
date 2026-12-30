import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

interface ConfigurationSection {
  properties?: Record<string, Record<string, unknown>>;
}

const manifest = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as {
  contributes?: { configuration?: ConfigurationSection | ConfigurationSection[] };
};

const sections = manifest.contributes?.configuration;
const entries = (Array.isArray(sections) ? sections : [sections]).flatMap((section) =>
  Object.entries(section?.properties ?? {}),
);
const setting = entries.find(([key]) => key === 'clawAI.agent.autoContinueMax')?.[1];

describe('clawAI.agent.autoContinueMax', () => {
  it('is an application-scoped integer from 0 to 100, default 10', () => {
    expect(setting).toBeDefined();
    expect(setting?.type).toBe('integer');
    expect(setting?.default).toBe(10);
    expect(setting?.minimum).toBe(0);
    expect(setting?.maximum).toBe(100);
    expect(setting?.scope).toBe('application');
  });
});
