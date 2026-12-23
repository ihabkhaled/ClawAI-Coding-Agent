import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { deviceProfile } from '../../src/core/browser-device';
import { loadPlaywright } from '../../src/sdk/browser-session';
import { createBrowserTool } from '../../src/sdk/browser-tool';

import { startTestSite } from './browser-tool.helpers';

import type { BrowserTool } from '../../src/sdk/browser-tool.types';
import type { TestSite } from './browser-tool.helpers';

async function canLaunch(): Promise<boolean> {
  try {
    const playwright = await loadPlaywright();
    const browser = await playwright.chromium.launch({ headless: true });
    await browser.close();
    return true;
  } catch {
    return false;
  }
}

vi.setConfig({ testTimeout: 40_000, hookTimeout: 30_000 });

describe('device profiles', () => {
  it('asks for nothing when no device argument is given', () => {
    expect(deviceProfile({ url: 'https://example.com' })).toBeUndefined();
  });

  it.each([
    ['phone-s', 320, 568],
    ['phone', 390, 844],
    ['phone-l', 430, 932],
    ['tablet', 768, 1024],
    ['laptop', 1280, 720],
    ['desktop', 1440, 900],
    ['desktop-l', 1920, 1080],
  ])('%s is %i by %i, and turns on its side', (device, width, height) => {
    expect(deviceProfile({ device: { name: device } })?.viewport).toEqual({ width, height });
    expect(deviceProfile({ device: { name: device, landscape: true } })?.viewport).toEqual({
      width: Math.max(width, height),
      height: Math.min(width, height),
    });
  });

  it('gives phones and tablets touch and dense pixels, and desktops neither', () => {
    expect(deviceProfile({ device: { name: 'phone' } })).toMatchObject({
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 3,
    });
    expect(deviceProfile({ device: { name: 'desktop' } })).toMatchObject({
      hasTouch: false,
      isMobile: false,
      deviceScaleFactor: 1,
    });
  });

  it('zooms the way a browser does: fewer CSS pixels, each one denser', () => {
    expect(deviceProfile({ device: { name: 'desktop', zoom: 2 } })).toMatchObject({
      viewport: { width: 720, height: 450 },
      deviceScaleFactor: 2,
    });
  });

  it('takes a colour scheme and a language on their own', () => {
    expect(deviceProfile({ device: { scheme: 'dark', locale: 'ar-EG' } })).toMatchObject({
      viewport: { width: 1280, height: 800 },
      colorScheme: 'dark',
      locale: 'ar-EG',
    });
  });

  it.each([
    [{ name: 'iphone-99' }, /device\.name/u],
    [{ name: '__proto__' }, /device\.name/u],
    [{ name: 'toString' }, /device\.name/u],
    ['phone', /is an object/u],
    [['phone'], /is an object/u],
    [null, /is an object/u],
    [{ executablePath: '/bin/sh' }, /is an object with only/u],
    [{ zoom: 0 }, /zoom/u],
    [{ zoom: 9 }, /zoom/u],
    [{ zoom: Number.NaN }, /zoom/u],
    [{ zoom: '2' }, /zoom/u],
    [{ scheme: 'sepia' }, /scheme/u],
    [{ locale: 'ar; rm -rf /' }, /locale/u],
    [{ locale: 'x'.repeat(400) }, /locale/u],
    [{ landscape: 'yes' }, /landscape/u],
    [{ name: 'phone-s', zoom: 4 }, /too small/u],
  ])('refuses %j', (device, message) => {
    expect(() => deviceProfile({ device })).toThrow(message);
  });
});

type Result = Record<string, unknown>;

describe.skipIf(!(await canLaunch()))('browser.page on a chosen device', () => {
  let site: TestSite;
  let scratch: string;
  let tool: BrowserTool;

  const call = async (operation: string, args: Result = {}): Promise<Result> =>
    (await tool.execute(operation, args)) as Result;
  const facts = async (): Promise<string> => String((await call('snapshot')).text);

  beforeAll(async () => {
    site = await startTestSite();
    scratch = mkdtempSync(path.join(tmpdir(), 'clawai-browser-device-'));
    tool = createBrowserTool({ allowHosts: [site.host], scratchDirectory: scratch });
  });

  afterAll(async () => {
    tool.dispose();
    await site.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  it('gives the page the real width, density, touch, scheme and language', async () => {
    const opened = await call('open', {
      url: `${site.origin}/device`,
      device: { name: 'phone', scheme: 'dark', locale: 'ar-EG' },
    });

    expect(opened.device).toEqual({ width: 390, height: 844, scale: 3, touch: true });
    expect(await facts()).toContain('w=390 dpr=3 touch=yes dark=yes lang=ar-EG seen=no');
  });

  it('keeps what the page stored, and the run limits, across a device change', async () => {
    const first = await call('screenshot');
    await call('open', { url: `${site.origin}/device`, device: { name: 'desktop' } });

    expect(await facts()).toContain('w=1440 dpr=1 touch=no dark=no');
    expect(await facts()).toContain('seen=yes');
    const second = await call('screenshot');
    expect(String(first.path)).toContain('shot-1.png');
    expect(String(second.path)).toContain('shot-2.png');
    expect(first.width).toBe(1170);
  });

  it('keeps the same browser when open names no device', async () => {
    await call('open', { url: `${site.origin}/device` });

    expect(await facts()).toContain('w=1440 dpr=1');
  });

  it('lays a left-to-right page out right to left when told to', async () => {
    const opened = await call('open', {
      url: `${site.origin}/direction`,
      device: { name: 'phone', rtl: true },
    });

    expect(opened.device).toMatchObject({ rtl: true });
    expect(await facts()).toContain('direction=rtl');
  });

  it('keeps the address check after a device change', async () => {
    await expect(
      call('open', { url: 'http://169.254.169.254/latest', device: { name: 'tablet' } }),
    ).rejects.toThrow(/private or local|Navigation was blocked/u);
    await call('open', { url: `${site.origin}/private-subresource`, device: { name: 'tablet' } });

    const network = await call('network');
    expect(JSON.stringify(network.refusedByAddressCheck)).toContain('169.254.169.254');
  });
});
