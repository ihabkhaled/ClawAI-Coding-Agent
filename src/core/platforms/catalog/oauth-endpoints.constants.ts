/**
 * Sign-in addresses of providers whose own discovery metadata cannot be used as it is. Each row that
 * uses one still needs the user's own registered app. Read 2026-12-23 on:
 * https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow and the
 * Google Workspace MCP pages.
 */
export const GOOGLE_OAUTH_ENDPOINTS = {
  authorization: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
} as const;

/** Work and school accounts only (`organizations`), which is what the Microsoft servers accept. */
export const ENTRA_WORK_OAUTH_ENDPOINTS = {
  authorization: 'https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize',
  token: 'https://login.microsoftonline.com/organizations/oauth2/v2.0/token',
} as const;
