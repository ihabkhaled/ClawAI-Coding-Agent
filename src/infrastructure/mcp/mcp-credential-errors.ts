/** The user has saved no token for this exact server. Nothing was contacted. */
export class McpTokenMissingError extends Error {
  constructor(server: string) {
    super(
      `MCP server "${server}" needs a token, and none is saved for this exact address or command. It was not contacted.`,
    );
    this.name = 'McpTokenMissingError';
  }
}

export class McpTokenRefusedError extends Error {
  constructor(server: string) {
    super(
      `MCP server "${server}" refused the saved token (HTTP 401). Replace the token; it was not tried again.`,
    );
    this.name = 'McpTokenRefusedError';
  }
}
