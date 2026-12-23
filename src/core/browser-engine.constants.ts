/** The engines every network rule holds on, so a user may make one the default. */
export const BROWSER_GUARDED_ENGINES = ['chromium', 'chrome', 'msedge', 'firefox'] as const;

/** Every engine that can be named; `webkit` is known so that it gets a reason, not a typo message. */
export const BROWSER_ENGINES = [...BROWSER_GUARDED_ENGINES, 'webkit'] as const;

export const BROWSER_DEFAULT_ENGINE = 'chromium';

/** Loopback is exempt from a proxy unless said otherwise; here nothing is. */
export const BROWSER_PROXY_BYPASS = '<-loopback>';

/** WebRTC would otherwise reach addresses over UDP without passing the proxy. */
export const BROWSER_GUARD_ARGS: readonly string[] = [
  '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
];

/** How every Chromium-family browser is started. */
export const BROWSER_CHROMIUM_ARGS: readonly string[] = [
  ...BROWSER_GUARD_ARGS,
  '--disable-dev-shm-usage',
  '--no-first-run',
];

/**
 * Firefox's side of the same guard: no WebRTC, WebTransport or HTTP/3 (all UDP,
 * which a proxy never sees), loopback through the proxy, never a direct
 * connection when the proxy fails, and no name lookups of its own.
 */
export const BROWSER_FIREFOX_GUARD_PREFS: Readonly<Record<string, string | number | boolean>> = {
  'media.peerconnection.enabled': false,
  'network.webtransport.enabled': false,
  'network.http.http3.enable': false,
  'network.proxy.allow_hijacking_localhost': true,
  'network.proxy.failover_direct': false,
  'network.dns.disablePrefetch': true,
  'network.dns.disablePrefetchFromHTTPS': true,
  'network.predictor.enabled': false,
  'network.http.speculative-parallel-limit': 0,
  'network.trr.mode': 5,
};

export const BROWSER_WEBKIT_REFUSAL =
  'The webkit engine is not offered: it has no switch to turn off WebRTC and other direct ' +
  'connections, so a page could reach your network around the address check. Use chromium, ' +
  'chrome, msedge or firefox.';

/** How Playwright says the browser itself is absent, for its own builds and for installed ones. */
export const BROWSER_NOT_INSTALLED_PATTERN =
  /Executable doesn't exist|distribution '[^']*' is not found/u;
