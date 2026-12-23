import { ENTRA_WORK_OAUTH_ENDPOINTS, GOOGLE_OAUTH_ENDPOINTS } from './oauth-endpoints.constants';

import type { PlatformEntry } from '../platform-catalog.types';

/**
 * Google and Microsoft. Neither registers clients by itself, so the user brings their own registered app
 * (Google: client id and secret; Microsoft: an Entra app, public client).
 * The Google addresses end in `/mcp/v1self`: Google's endpoint for a client without form
 * elicitation, which leaves out the tools that need Google's own approval form. Contacts has none.
 * The scopes are the narrow ones: Gmail can draft but not relabel or delete.
 */
export const OFFICE_PLATFORMS: readonly PlatformEntry[] = [
  {
    id: 'gmail',
    name: 'Gmail',
    category: 'communication',
    summary: 'Search and read mail, and prepare drafts. Needs your own Google OAuth client.',
    publisher: 'vendor',
    transport: { kind: 'http', url: 'https://gmailmcp.googleapis.com/mcp/v1self' },
    signIn: {
      kind: 'oauth',
      needsClientId: true,
      clientSecret: 'required',
      endpoints: GOOGLE_OAUTH_ENDPOINTS,
      scopes: [
        'https://www.googleapis.com/auth/gmail.readonly',
        'https://www.googleapis.com/auth/gmail.compose',
      ],
    },
    docsUrl: 'https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server',
    checkedOn: '2026-12-23',
  },
  {
    id: 'google-drive',
    name: 'Google Drive',
    category: 'documents',
    summary: 'Find, read and add files. Needs your own Google OAuth client.',
    publisher: 'vendor',
    transport: { kind: 'http', url: 'https://drivemcp.googleapis.com/mcp/v1self' },
    signIn: {
      kind: 'oauth',
      needsClientId: true,
      clientSecret: 'required',
      endpoints: GOOGLE_OAUTH_ENDPOINTS,
      scopes: [
        'https://www.googleapis.com/auth/drive.readonly',
        'https://www.googleapis.com/auth/drive.file',
      ],
    },
    docsUrl: 'https://developers.google.com/workspace/drive/api/guides/configure-mcp-server',
    checkedOn: '2026-12-23',
  },
  {
    id: 'google-docs',
    name: 'Google Docs',
    category: 'documents',
    summary: 'Read and update documents. Needs your own Google OAuth client.',
    publisher: 'vendor',
    transport: { kind: 'http', url: 'https://docsmcp.googleapis.com/mcp/v1self' },
    signIn: {
      kind: 'oauth',
      needsClientId: true,
      clientSecret: 'required',
      endpoints: GOOGLE_OAUTH_ENDPOINTS,
      scopes: [
        'https://www.googleapis.com/auth/drive.readonly',
        'https://www.googleapis.com/auth/drive.file',
        'https://www.googleapis.com/auth/documents',
      ],
    },
    docsUrl: 'https://developers.google.com/workspace/docs/api/guides/configure-mcp-server',
    checkedOn: '2026-12-23',
  },
  {
    id: 'google-sheets',
    name: 'Google Sheets',
    category: 'documents',
    summary: 'Read and update spreadsheets. Needs your own Google OAuth client.',
    publisher: 'vendor',
    transport: { kind: 'http', url: 'https://sheetsmcp.googleapis.com/mcp/v1self' },
    signIn: {
      kind: 'oauth',
      needsClientId: true,
      clientSecret: 'required',
      endpoints: GOOGLE_OAUTH_ENDPOINTS,
      scopes: [
        'https://www.googleapis.com/auth/drive.readonly',
        'https://www.googleapis.com/auth/drive.file',
        'https://www.googleapis.com/auth/spreadsheets',
      ],
    },
    docsUrl: 'https://developers.google.com/workspace/sheets/api/guides/configure-mcp-server',
    checkedOn: '2026-12-23',
  },
  {
    id: 'google-slides',
    name: 'Google Slides',
    category: 'documents',
    summary: 'Read and update presentations. Needs your own Google OAuth client.',
    publisher: 'vendor',
    transport: { kind: 'http', url: 'https://slidesmcp.googleapis.com/mcp/v1self' },
    signIn: {
      kind: 'oauth',
      needsClientId: true,
      clientSecret: 'required',
      endpoints: GOOGLE_OAUTH_ENDPOINTS,
      scopes: [
        'https://www.googleapis.com/auth/drive.readonly',
        'https://www.googleapis.com/auth/drive.file',
        'https://www.googleapis.com/auth/presentations',
      ],
    },
    docsUrl: 'https://developers.google.com/workspace/slides/api/guides/configure-mcp-server',
    checkedOn: '2026-12-23',
  },
  {
    id: 'google-calendar',
    name: 'Google Calendar',
    category: 'communication',
    summary: 'See, plan and change events. Needs your own Google OAuth client.',
    publisher: 'vendor',
    transport: { kind: 'http', url: 'https://calendarmcp.googleapis.com/mcp/v1self' },
    signIn: {
      kind: 'oauth',
      needsClientId: true,
      clientSecret: 'required',
      endpoints: GOOGLE_OAUTH_ENDPOINTS,
      scopes: [
        'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
        'https://www.googleapis.com/auth/calendar.events.freebusy',
        'https://www.googleapis.com/auth/calendar.events',
      ],
    },
    docsUrl: 'https://developers.google.com/workspace/calendar/api/guides/configure-mcp-server',
    checkedOn: '2026-12-23',
  },
  {
    id: 'google-chat',
    name: 'Google Chat',
    category: 'communication',
    summary: 'Search and read conversations. Needs your own Google OAuth client.',
    publisher: 'vendor',
    transport: { kind: 'http', url: 'https://chatmcp.googleapis.com/mcp/v1self' },
    signIn: {
      kind: 'oauth',
      needsClientId: true,
      clientSecret: 'required',
      endpoints: GOOGLE_OAUTH_ENDPOINTS,
      scopes: [
        'https://www.googleapis.com/auth/chat.spaces.readonly',
        'https://www.googleapis.com/auth/chat.memberships.readonly',
        'https://www.googleapis.com/auth/chat.messages.readonly',
      ],
    },
    docsUrl: 'https://developers.google.com/workspace/chat/api/guides/configure-mcp-server',
    checkedOn: '2026-12-23',
  },
  {
    id: 'google-tasks',
    name: 'Google Tasks',
    category: 'project-management',
    summary: 'Read and update your task lists. Needs your own Google OAuth client.',
    publisher: 'vendor',
    transport: { kind: 'http', url: 'https://tasksmcp.googleapis.com/mcp/v1self' },
    signIn: {
      kind: 'oauth',
      needsClientId: true,
      clientSecret: 'required',
      endpoints: GOOGLE_OAUTH_ENDPOINTS,
      scopes: ['https://www.googleapis.com/auth/tasks'],
    },
    docsUrl: 'https://developers.google.com/workspace/tasks/guides/configure-mcp-server',
    checkedOn: '2026-12-23',
  },
  {
    id: 'google-contacts',
    name: 'Google Contacts',
    category: 'communication',
    summary: 'Look up people and contacts. Needs your own Google OAuth client.',
    publisher: 'vendor',
    transport: { kind: 'http', url: 'https://people.googleapis.com/mcp/v1' },
    signIn: {
      kind: 'oauth',
      needsClientId: true,
      clientSecret: 'required',
      endpoints: GOOGLE_OAUTH_ENDPOINTS,
      scopes: [
        'https://www.googleapis.com/auth/contacts.readonly',
        'https://www.googleapis.com/auth/directory.readonly',
        'https://www.googleapis.com/auth/userinfo.profile',
      ],
    },
    docsUrl: 'https://developers.google.com/workspace/guides/configure-mcp-servers',
    checkedOn: '2026-12-23',
  },
  {
    id: 'microsoft-365',
    name: 'Microsoft 365 (Work IQ)',
    category: 'documents',
    summary:
      'Mail, files, Teams and calendar for work accounts. Needs an Entra app and administrator consent.',
    publisher: 'vendor',
    transport: { kind: 'http', url: 'https://workiq.svc.cloud.microsoft/mcp' },
    signIn: {
      kind: 'oauth',
      needsClientId: true,
      endpoints: ENTRA_WORK_OAUTH_ENDPOINTS,
      scopes: ['api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask'],
    },
    docsUrl:
      'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/quickstart/github-copilot-cli',
    checkedOn: '2026-12-23',
  },
];
