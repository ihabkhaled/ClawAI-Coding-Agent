import { BrowserEvidenceTap } from './browser-evidence-tap';

/**
 * The one tap every browser call passes. Process-wide, like the live browser
 * pages it is read with: the router and the feature are built far apart.
 */
export const BROWSER_EVIDENCE_TAP = new BrowserEvidenceTap();
