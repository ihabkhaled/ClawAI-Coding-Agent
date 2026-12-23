import net from 'node:net';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => {
  const state = {
    launches: [] as { family: string; options: Record<string, unknown> }[],
    start: (options: Record<string, unknown>): Promise<unknown> => Promise.resolve(options),
    userValue: undefined as unknown,
    workspaceValue: undefined as unknown,
  };
  return state;
});

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  workspace: {
    getConfiguration: () => ({
      inspect: () => ({ globalValue: editor.userValue, workspaceValue: editor.workspaceValue }),
    }),
  },
}));
vi.mock('playwright-core', () => {
  const launcher = (family: string): { launch: (options: Record<string, unknown>) => unknown } => ({
    launch: (options) => {
      editor.launches.push({ family, options });
      return editor.start(options);
    },
  });
  return { chromium: launcher('chromium'), firefox: launcher('firefox') };
});

import { deviceContextOptions, deviceEngine, deviceProfile } from '../../src/core/browser-device';
import { browserEngine, engineLaunch, engineMissing } from '../../src/core/browser-engine';
import { browserOperationSchema } from '../../src/core/browser-operation';
import { userBrowserEngine } from '../../src/infrastructure/browser-engine-setting';
import { PlaywrightBrowserDriver } from '../../src/infrastructure/playwright-browser-driver';
import { createBrowserTool } from '../../src/sdk/browser-tool';

import type { BrowserEngine } from '../../src/core/browser-engine.types';
import type { BrowserOperation, BrowserScope } from '../../src/core/browser-operation';
import type { VscodeFileTransactionAdapter } from '../../src/infrastructure/vscode-file-transaction-adapter';
import type { PlaywrightLoader } from '../../src/sdk/browser-session.types';

type Route = 'proxy' | 'direct' | 'nowhere';

/** Asks for an address the way a browser does: through its proxy, or around it. */
function visit(proxyServer: string, address: string, route: Route): Promise<void> {
  if (route === 'nowhere') return Promise.resolve();
  const target = new URL(route === 'proxy' ? proxyServer : address);
  return new Promise((done) => {
    const socket = net.connect(Number(target.port), '127.0.0.1', () => {
      socket.write(`GET ${address} HTTP/1.1\r\nHost: ${new URL(address).host}\r\n\r\n`);
    });
    socket.once('data', () => socket.destroy());
    socket.once('error', () => undefined);
    socket.once('close', () => {
      done();
    });
  });
}

interface FakeBrowser {
  readonly close: ReturnType<typeof vi.fn>;
  readonly contexts: Record<string, unknown>[];
  readonly scripts: string[];
}

function fakeBrowser(
  options: Record<string, unknown>,
  behaviour: { readonly route: Route; readonly webRtcOff?: boolean | undefined },
): FakeBrowser {
  const { server } = options.proxy as { server: string };
  const contexts: Record<string, unknown>[] = [];
  const scripts: string[] = [];
  const page = {
    evaluate: () => Promise.resolve(behaviour.webRtcOff ?? true),
    goto: async (address: string) => {
      if (new URL(address).hostname !== '127.0.0.1') return null;
      await visit(server, address, behaviour.route);
      return null;
    },
    on: () => undefined,
    url: () => 'https://example.com/',
    title: () => Promise.resolve('Example'),
    waitForLoadState: () => Promise.resolve(),
  };
  const browser = {
    contexts,
    scripts,
    close: vi.fn(() => Promise.resolve()),
    newContext: (context: Record<string, unknown>) => {
      contexts.push(context);
      return Promise.resolve({
        newPage: () => Promise.resolve(page),
        close: () => Promise.resolve(),
        on: () => undefined,
        route: () => Promise.resolve(),
        setDefaultTimeout: () => undefined,
        setDefaultNavigationTimeout: () => undefined,
        newCDPSession: () =>
          Promise.resolve({ on: () => undefined, send: () => Promise.resolve() }),
        addInitScript: (script: string) => {
          scripts.push(script);
          return Promise.resolve();
        },
      });
    },
  };
  return browser;
}

const portIsOpen = (server: string): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = net.connect(Number(new URL(server).port), '127.0.0.1');
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      resolve(false);
    });
  });

describe('choosing an engine', () => {
  it.each(['chromium', 'chrome', 'msedge', 'firefox'])('accepts %s', (engine) => {
    expect(browserEngine(engine)).toBe(engine);
  });

  it.each(['Firefox', 'opera', '__proto__', '', '/usr/bin/sh', 7, null])('refuses %j', (value) => {
    expect(() => browserEngine(value)).toThrow(/one of: chromium, chrome, msedge, firefox/u);
  });

  it('says why webkit is not offered', () => {
    expect(() => browserEngine('webkit')).toThrow(/WebRTC.*Use chromium/su);
    expect(() => engineLaunch('webkit', 'http://127.0.0.1:1')).toThrow(/not offered/u);
  });

  it('is read from the device object without changing the screen', () => {
    expect(deviceEngine({ device: { engine: 'firefox' } })).toBe('firefox');
    expect(deviceProfile({ device: { engine: 'firefox' } })).toBeUndefined();
    expect(deviceEngine({ device: { name: 'phone' } })).toBeUndefined();
    expect(() => deviceEngine({ device: { engine: 'webkit' } })).toThrow(/not offered/u);
  });
});

describe('how each engine is started', () => {
  const proxy = 'http://127.0.0.1:4000';

  it.each<BrowserEngine>(['chromium', 'chrome', 'msedge', 'firefox'])(
    '%s has no window by default and only the proxy as a way out',
    (engine) => {
      const { options } = engineLaunch(engine, proxy);

      expect(options.headless).toBe(true);
      expect(options.proxy.server).toBe(proxy);
    },
  );

  it.each<BrowserEngine>(['chromium', 'chrome', 'msedge'])(
    '%s sends loopback through the proxy and keeps WebRTC off UDP',
    (engine) => {
      const { family, options } = engineLaunch(engine, proxy);

      expect(family).toBe('chromium');
      expect(options.proxy.bypass).toBe('<-loopback>');
      expect(options.args).toContain('--force-webrtc-ip-handling-policy=disable_non_proxied_udp');
      expect(options.channel).toBe(engine === 'chromium' ? undefined : engine);
    },
  );

  it('turns off every direct connection in Firefox', () => {
    const { family, options } = engineLaunch('firefox', proxy);

    expect(family).toBe('firefox');
    expect(options.proxy.bypass).toBeUndefined();
    expect(options.firefoxUserPrefs).toMatchObject({
      'media.peerconnection.enabled': false,
      'network.webtransport.enabled': false,
      'network.http.http3.enable': false,
      'network.proxy.allow_hijacking_localhost': true,
      'network.proxy.failover_direct': false,
    });
  });

  it('uses a custom executable for chromium only', () => {
    expect(engineLaunch('chromium', proxy, '/opt/chrome').options.executablePath).toBe(
      '/opt/chrome',
    );
    expect(engineLaunch('firefox', proxy, '/opt/chrome').options).not.toHaveProperty(
      'executablePath',
    );
    expect(engineLaunch('msedge', proxy, '/opt/chrome').options).not.toHaveProperty(
      'executablePath',
    );
  });

  it('gives the exact install command for an absent engine, and hides the path', () => {
    const own = engineMissing('firefox', "Executable doesn't exist at /home/me/firefox");
    const installed = engineMissing(
      'chrome',
      "Chromium distribution 'chrome' is not found at C:\\",
    );

    expect(own).toContain('npx playwright-core install firefox');
    expect(own).not.toContain('/home/me');
    expect(installed).toContain('npx playwright-core install chrome');
    expect(engineMissing('firefox', 'crashed')).toBeUndefined();
  });
});

describe('right-to-left and mobile screens', () => {
  it('forces right-to-left only when asked', () => {
    expect(deviceProfile({ device: { rtl: true } })?.rtl).toBe(true);
    expect(deviceProfile({ device: { rtl: false } })).not.toHaveProperty('rtl');
    expect(() => deviceProfile({ device: { rtl: 'yes' } })).toThrow(/rtl/u);
  });

  it('gives the browser only options it knows, without the mobile mode Firefox lacks', () => {
    const phone = deviceProfile({ device: { name: 'phone', rtl: true, scheme: 'dark' } });
    if (phone === undefined) throw new Error('no device');

    expect(deviceContextOptions(phone, 'chrome')).toEqual({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      hasTouch: true,
      isMobile: true,
      colorScheme: 'dark',
    });
    expect(deviceContextOptions(phone, 'firefox')).not.toHaveProperty('isMobile');
  });
});

describe('the default engine setting', () => {
  it('is the user value, never the workspace one', () => {
    editor.workspaceValue = 'firefox';
    editor.userValue = undefined;
    expect(userBrowserEngine()).toBe('chromium');
    editor.userValue = 'msedge';
    expect(userBrowserEngine()).toBe('msedge');
  });

  it.each(['webkit', '/bin/sh', 3])('ignores %j', (value) => {
    editor.userValue = value;
    expect(userBrowserEngine()).toBe('chromium');
  });
});

describe('engines and devices in the editor browser', () => {
  const files = Object.create(null) as VscodeFileTransactionAdapter;
  const scope: BrowserScope = {
    allowedOrigins: [],
    privateOrigins: [],
    allowExternalNavigationWithApproval: true,
    allowDownloads: false,
    maxDownloadBytes: 1,
  };
  const operation = (fields: Record<string, unknown>): BrowserOperation =>
    browserOperationSchema.parse({ sessionId: 'session-12345', ...fields });
  let running: FakeBrowser | undefined;
  const starts = (behaviour: { route: Route; webRtcOff?: boolean | undefined }): void => {
    editor.start = (options) => {
      running = fakeBrowser(options, behaviour);
      return Promise.resolve(running);
    };
  };
  const proxyServer = (): string =>
    (editor.launches[0]?.options.proxy as { server: string } | undefined)?.server ?? '';

  beforeEach(() => {
    editor.launches.length = 0;
    running = undefined;
    starts({ route: 'proxy' });
  });

  it('starts the engine the call names, else the one from the settings', async () => {
    const driver = new PlaywrightBrowserDriver(files, process.cwd(), {
      engine: () => 'msedge',
      headless: true,
    });

    const named = await driver.execute(
      operation({ operation: 'launch', engine: 'firefox' }),
      scope,
    );
    await driver.disposeSession('session-12345');
    const fallback = await driver.execute(operation({ operation: 'launch' }), scope);
    await driver.disposeSession('session-12345');

    expect(named.structured).toEqual({ launched: true, engine: 'firefox' });
    expect(named.networkFailures).toEqual([]);
    expect(fallback.structured.engine).toBe('msedge');
    expect(editor.launches.map(({ family, options }) => [family, options.channel])).toEqual([
      ['firefox', undefined],
      ['chromium', 'msedge'],
    ]);
  });

  it.each([
    ['chrome', { route: 'direct' as const }, /without the address check/u],
    ['chrome', { route: 'nowhere' as const }, /do not pass the address check/u],
    ['firefox', { route: 'proxy' as const, webRtcOff: false }, /WebRTC/u],
  ])('refuses %s when it does not obey the guard: %j', async (engine, behaviour, message) => {
    starts(behaviour);
    const driver = new PlaywrightBrowserDriver(files, process.cwd(), { headless: true });

    await expect(driver.execute(operation({ operation: 'launch', engine }), scope)).rejects.toThrow(
      message,
    );

    expect(running?.close).toHaveBeenCalled();
    expect(await portIsOpen(proxyServer())).toBe(false);
  });

  it('shows the window of any engine unless told not to, so the user can take over', async () => {
    const driver = new PlaywrightBrowserDriver(files, process.cwd());

    await driver.execute(operation({ operation: 'launch', engine: 'firefox' }), scope);
    await driver.disposeSession('session-12345');

    expect(editor.launches[0]?.options.headless).toBe(false);
  });

  it('starts nothing for webkit and names the install command for an absent engine', async () => {
    const driver = new PlaywrightBrowserDriver(files, process.cwd(), { headless: true });

    await expect(
      driver.execute(operation({ operation: 'launch', engine: 'webkit' }), scope),
    ).rejects.toThrow(/not offered/u);
    expect(editor.launches).toEqual([]);

    editor.start = () => Promise.reject(new Error("Executable doesn't exist at /x"));
    await expect(
      driver.execute(operation({ operation: 'launch', engine: 'firefox' }), scope),
    ).rejects.toThrow('npx playwright-core install firefox');
    expect(await portIsOpen(proxyServer())).toBe(false);
  });

  it('opens a context as the named device, with downloads still off', async () => {
    const driver = new PlaywrightBrowserDriver(files, process.cwd(), { headless: true });
    await driver.execute(operation({ operation: 'launch' }), scope);
    const create = (fields: Record<string, unknown>): Promise<unknown> =>
      driver.execute(operation({ operation: 'new-context', ...fields }), scope);

    await create({ device: { name: 'tablet', landscape: true, rtl: true, locale: 'ar' } });
    await create({ viewport: { width: 800, height: 600 } });
    await create({});

    expect(running?.contexts).toEqual([
      {
        acceptDownloads: false,
        viewport: { width: 1024, height: 768 },
        deviceScaleFactor: 2,
        hasTouch: true,
        isMobile: true,
        locale: 'ar',
      },
      { acceptDownloads: false, viewport: { width: 800, height: 600 } },
      { acceptDownloads: false, viewport: { width: 1440, height: 900 } },
    ]);
    expect(running?.scripts).toHaveLength(1);
    await expect(
      create({ device: { name: 'phone' }, viewport: { width: 800, height: 600 } }),
    ).rejects.toThrow(/not both/u);
    await expect(create({ device: { engine: 'firefox' } })).rejects.toThrow(/on launch/u);
    await expect(create({ device: { executablePath: '/bin/sh' } })).rejects.toThrow(/only/u);
    await driver.disposeSession('session-12345');
  });
});

describe('engines in browser.page', () => {
  const url = 'https://example.com/';
  const absent: PlaywrightLoader = () => {
    const launch = (): Promise<never> =>
      Promise.reject(new Error("browserType.launch: Executable doesn't exist at /secret/path"));
    return Promise.resolve({ chromium: { launch }, firefox: { launch } });
  };

  it('tells how to install the engine a call names', async () => {
    const tool = createBrowserTool({}, absent);
    const failure = tool.execute('open', { url, device: { engine: 'firefox' } });

    await expect(failure).rejects.toThrow('npx playwright-core install firefox');
    tool.dispose();
  });

  it('refuses webkit and an unknown operator default before loading anything', async () => {
    const loader = vi.fn(absent);
    const named = createBrowserTool({}, loader);
    const configured = createBrowserTool({ engine: 'opera' }, loader);

    await expect(named.execute('open', { url, device: { engine: 'webkit' } })).rejects.toThrow(
      /not offered/u,
    );
    await expect(configured.execute('open', { url })).rejects.toThrow(/one of/u);
    expect(loader).not.toHaveBeenCalled();
    named.dispose();
    configured.dispose();
  });

  it('proves the guard before the allowed hosts open, then opens the page', async () => {
    editor.start = (options) => Promise.resolve(fakeBrowser(options, { route: 'proxy' }));
    const tool = createBrowserTool({ engine: 'chrome', allowHosts: ['127.0.0.1'] });

    const opened = await tool.execute('open', { url });

    expect(opened).toMatchObject({ engine: 'chrome', title: 'Example' });
    expect(opened).not.toHaveProperty('refusedByAddressCheck');
    tool.dispose();
  });

  it('closes an engine that goes around the address check', async () => {
    editor.launches.length = 0;
    let running: FakeBrowser | undefined;
    editor.start = (options) => {
      running = fakeBrowser(options, { route: 'direct' });
      return Promise.resolve(running);
    };
    const tool = createBrowserTool({ engine: 'chrome' });

    await expect(tool.execute('open', { url })).rejects.toThrow(/without the address check/u);
    expect(running?.close).toHaveBeenCalled();
    tool.dispose();
  });
});
