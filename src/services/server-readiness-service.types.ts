import type { ConnectionPin } from '../sdk/pinned-connection.types';

/** Whether a probe may be sent: why not, or where it must connect. */
export type ReadinessVerdict = { readonly pin: ConnectionPin } | { readonly refusal: string };
