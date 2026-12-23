/** Refusals kept for reports; older ones are dropped. */
export const COMMAND_EGRESS_MAX_REFUSALS = 50;
/** Refusals one command result carries. */
export const COMMAND_EGRESS_REPORTED_REFUSALS = 10;
/** A refusal quotes a host name the command chose, so its length is bounded. */
export const COMMAND_EGRESS_REFUSAL_CHARS = 300;
export const COMMAND_EGRESS_DIRECTORY_PREFIX = 'clawai-egress-';
export const COMMAND_EGRESS_SOCKET_NAME = 'proxy.sock';
