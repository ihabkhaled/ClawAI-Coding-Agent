/** SecretStorage key prefix of the tokens a user entered for MCP servers. */
export const MCP_CREDENTIAL_SECRET_PREFIX = 'clawai.mcp.credential.';

/** Shorter values are refused: hiding one in a server's answers would hide ordinary words. */
export const MCP_CREDENTIAL_MIN_LENGTH = 8;
export const MCP_CREDENTIAL_MAX_LENGTH = 4_096;

export const MCP_CREDENTIAL_MASK = '[REDACTED]';

/** Words joined by single dashes or underscores, such as `X-Api-Key`. */
export const MCP_CREDENTIAL_HEADER_PATTERN = /^[A-Za-z][A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)*$/u;
export const MCP_CREDENTIAL_HEADER_MAX_LENGTH = 64;

/** The one reserved header a token may be named for, since no OAuth sign-in shares its entry. */
export const MCP_CREDENTIAL_AUTHORIZATION_HEADER = 'authorization';

/** A scheme word a vendor wants before the token, such as `ApiKey ` or `Token token=`. */
export const MCP_CREDENTIAL_PREFIX_PATTERN = /^[A-Za-z][A-Za-z0-9 _=:-]{0,39}$/u;

/** A user name for `Authorization: Basic`. RFC 7617: a colon would end it early. */
export const MCP_CREDENTIAL_USERNAME_PATTERN =
  /^(?=[^ ])[\x20-\x39\x3b-\x7e]{0,199}[\x21-\x39\x3b-\x7e]$/u;

/** Headers that route, frame or describe a request, or that have a sign-in of their own. */
export const MCP_CREDENTIAL_RESERVED_HEADER_PATTERN =
  /^(?:accept(?:-.*)?|authorization|connection|content-.*|cookie2?|expect|forwarded|host|keep-alive|last-event-id|mcp-.*|origin|proxy-.*|referer|sec-.*|set-cookie|te|trailer|transfer-encoding|upgrade|user-agent|via|x-forwarded-.*)$/iu;

export const MCP_CREDENTIAL_VARIABLE_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/u;
export const MCP_CREDENTIAL_VARIABLE_MAX_LENGTH = 128;

/** Variables that decide which program or library runs, or where its traffic goes. */
export const MCP_CREDENTIAL_RESERVED_VARIABLE_PATTERN =
  /^(?:bash_env|comspec|dyld_.*|env|git_(?:config|exec|ssh).*|(?:all|ftp|https?|no)_proxy|ifs|java_tool_options|ld_.*|node_.*|npm_config_.*|pathext|perl5.*|python.*|ruby(?:lib|opt)|shell|uv_.*)$/iu;
