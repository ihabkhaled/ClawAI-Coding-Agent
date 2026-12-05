/** A flag whose following argument is a secret, such as `--api-key VALUE`. */
export const MCP_SENSITIVE_FLAG_PATTERN =
  /^--?[A-Za-z0-9_-]{0,64}(?:token|secret|password|passphrase|api-?key|credential|authorization|cookie)$/iu;

/** How many approved-but-not-yet-run MCP invocations are remembered. */
export const MCP_MAX_PENDING_APPROVALS = 200;

/**
 * How long a pin pushed out of the pending table by `MCP_MAX_PENDING_APPROVALS`
 * is still refused rather than forgotten. Age-based, never count-based: a count
 * cap here would let enough simultaneous approvals silently turn an evicted,
 * never-executed invocation back into one `execute` treats as never needing
 * approval at all (fail open). A day is far longer than any approval card or
 * run could still be legitimately pending.
 */
export const MCP_EVICTED_RETENTION_MS = 24 * 60 * 60 * 1_000;

/** Matches no server, so a card that could not show one never lets one start. */
export const MCP_UNSHOWN_FINGERPRINT = 'unshown';

/** `--api-key=VALUE` in one argument: the name stays, the value is masked. */
export const MCP_SENSITIVE_ASSIGNMENT_PATTERN =
  /^(--?[A-Za-z0-9_-]{0,64}(?:token|secret|password|passphrase|api-?key|credential|authorization|cookie)=)\S+$/iu;

/** Query parameters of a server address whose values are credentials. */
export const MCP_SENSITIVE_QUERY_NAME =
  /^(?:access_token|refresh_token|id_token|token|api_key|apikey|key|secret|password|code|authorization_code)$/iu;
