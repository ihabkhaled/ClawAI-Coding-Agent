/** RFC 9728 and OpenID discovery; the RFC 8414 path is `MCP_OAUTH_METADATA_PATH`. */
export const MCP_RESOURCE_METADATA_PATH = '/.well-known/oauth-protected-resource';
export const MCP_OPENID_METADATA_PATH = '/.well-known/openid-configuration';

/** The error a server answers 403 with when the token lacks a scope (RFC 6750). */
export const MCP_INSUFFICIENT_SCOPE = 'insufficient_scope';

/** SecretStorage prefix of a registered client; tokens use `MCP_OAUTH_SECRET_PREFIX`. */
export const MCP_OAUTH_CLIENT_SECRET_PREFIX = 'clawai.mcp.oauth-client.';

/** SecretStorage prefix of a client secret the user typed for a configured client id. */
export const MCP_OAUTH_TYPED_SECRET_PREFIX = 'clawai.mcp.oauth-secret.';

/** Both loopback listeners answer on this address and path. */
export const MCP_OAUTH_CALLBACK_HOST = '127.0.0.1';
export const MCP_OAUTH_CALLBACK_PATH = '/auth/callback';

/** What the authorization server shows the user on its consent page. */
export const MCP_OAUTH_CLIENT_NAME = 'ClawAI Coding Agent';
export const MCP_OAUTH_CLIENT_URI = 'https://claw-ai.co';

/** Bounds on what an authorization server or an MCP server may answer. */
export const MCP_OAUTH_MAX_RESPONSE_BYTES = 262_144;
export const MCP_OAUTH_MAX_CHALLENGE_CHARACTERS = 8_192;
export const MCP_OAUTH_MAX_SCOPES = 50;
export const MCP_OAUTH_MAX_SCOPE_CHARACTERS = 200;

/** More new scopes than a person can read in one question are refused, not cut. */
export const MCP_OAUTH_MAX_STEP_UP_SCOPES = 20;

/** RFC 7591 error codes; any other text a server sends is never shown. */
export const MCP_REGISTRATION_ERRORS = [
  'invalid_redirect_uri',
  'invalid_client_metadata',
  'invalid_software_statement',
  'unapproved_software_statement',
] as const;
