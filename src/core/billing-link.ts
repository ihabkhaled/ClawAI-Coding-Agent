import {
  BILLING_LINK_PROTOCOLS,
  BILLING_PAGE_SEGMENT,
  LOOPBACK_HOSTS,
} from './billing-link.constants';

function webUrl(value: string): URL | undefined {
  try {
    const url = new URL(value);
    return BILLING_LINK_PROTOCOLS.includes(url.protocol) ? url : undefined;
  } catch {
    return undefined;
  }
}

/** The billing page of the web app at `frontendUrl`; nothing for an address that is not http(s). */
export function billingPageUrl(frontendUrl: string): string | undefined {
  const url = webUrl(frontendUrl);
  if (url === undefined) return undefined;
  const base = url.pathname.endsWith('/') ? url.pathname : `${url.pathname}/`;
  return `${url.origin}${base}${BILLING_PAGE_SEGMENT}`;
}

/**
 * The billing page for a CLI, which knows only the API address. A hosted server
 * serves both from one origin; a local port does not, so nothing is guessed.
 */
export function billingPageForBackend(backendUrl: string): string | undefined {
  const url = webUrl(backendUrl);
  if (url === undefined || LOOPBACK_HOSTS.includes(url.hostname)) return undefined;
  return `${url.origin}/${BILLING_PAGE_SEGMENT}`;
}
