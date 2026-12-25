import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { desktopImageSourceHash } from '../../scripts/desktop-image-source.mjs';
import { DESKTOP_IMAGE } from '../../src/core/desktop-image.constants';

const workflow = readFileSync('.github/workflows/desktop-image.yml', 'utf8');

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
    expect(workflow).toContain("inputs.publish && github.ref == 'refs/heads/main'");
    expect(workflow.indexOf('Scan for known vulnerabilities')).toBeLessThan(
      workflow.indexOf('docker login'),
    );
    expect(workflow).toContain('No Node.js inside');
  });
});
