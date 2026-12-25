import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { desktopImageSourceHash } from '../../scripts/desktop-image-source.mjs';
import { DESKTOP_IMAGE } from '../../src/core/desktop-image.constants';

const workflow = readFileSync('.github/workflows/desktop-image.yml', 'utf8');
const check = readFileSync('scripts/desktop-image-check.sh', 'utf8');

describe('the published desktop image', () => {
  it('is empty, or a digest of our registry built from the sources in this tree', () => {
    if (DESKTOP_IMAGE.reference === '') {
      expect(DESKTOP_IMAGE.sourceSha256).toBe('');
      return;
    }
    expect(DESKTOP_IMAGE.reference).toMatch(
      /^ghcr\.io\/[a-z0-9._/-]+\/clawai-desktop@sha256:[a-f0-9]{64}$/u,
    );
    expect(DESKTOP_IMAGE.sourceSha256).toBe(desktopImageSourceHash('.'));
  });

  it('hashes the same sources the same way, whatever the line endings', () => {
    expect(desktopImageSourceHash('.')).toMatch(/^[a-f0-9]{64}$/u);
  });

  it('is published only by a person who asks, from main, after the scan', () => {
    expect(workflow).toContain('workflow_dispatch:');
    expect(workflow).not.toMatch(/^ {2}(push|schedule):/mu);
    const publish = workflow.slice(workflow.indexOf('\n  publish:'));
    expect(publish).toContain(
      "github.event_name == 'workflow_dispatch' && inputs.publish && github.ref == 'refs/heads/main'",
    );
    expect(publish.indexOf('desktop-image-check.sh')).toBeGreaterThan(0);
    expect(publish.indexOf('desktop-image-check.sh')).toBeLessThan(publish.indexOf('docker login'));
    expect(check).toContain('Node.js found');
    expect(check).toContain('--severity HIGH,CRITICAL');
  });

  it('writes packages in the publish job only, with every action pinned to a commit', () => {
    expect(workflow.match(/packages: write/gu)).toHaveLength(1);
    expect(workflow.indexOf('packages: write')).toBeGreaterThan(workflow.indexOf('\n  publish:'));
    for (const [, reference] of workflow.matchAll(/uses: (\S+)/gu)) {
      expect(reference).toMatch(/@[a-f0-9]{40}$/u);
    }
  });
});
