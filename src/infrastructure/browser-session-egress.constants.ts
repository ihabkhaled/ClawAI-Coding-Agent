/** Loopback is exempt from a proxy unless said otherwise; here nothing is. */
export const BROWSER_PROXY_BYPASS = '<-loopback>';

/** WebRTC would otherwise reach addresses over UDP without passing the proxy. */
export const BROWSER_GUARD_ARGS: readonly string[] = [
  '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
];

/** How a refusal starts in the browser's network log. */
export const BROWSER_REFUSAL_PREFIX = 'refused: ';

export const BROWSER_ALLOW_HINT =
  ' (add its origin to clawAI.browserOrigins in your user settings, or approve a navigation to it)';
