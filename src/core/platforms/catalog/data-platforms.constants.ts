import type { PlatformInput } from '../platform-catalog.types';

/** The day every vendor page behind the data, business, AI and developer rows was read. */
export const DATA_PLATFORMS_CHECKED_ON = '2026-12-23';

/** A lower-case public host name: no scheme, port, path, user part or bare IP address. */
const PUBLIC_HOST_PATTERN =
  '^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$';

export const LOOKER_HOST_INPUT: PlatformInput = {
  id: 'host',
  label: 'Looker host name',
  placeholder: 'example.cloud.looker.com',
  pattern: PUBLIC_HOST_PATTERN,
};

export const TABLEAU_HOST_INPUT: PlatformInput = {
  id: 'host',
  label: 'Tableau host name',
  placeholder: 'my-tableau-server.com',
  pattern: PUBLIC_HOST_PATTERN,
};

export const METABASE_HOST_INPUT: PlatformInput = {
  id: 'host',
  label: 'Metabase host name',
  placeholder: 'metabase.example.com',
  pattern: PUBLIC_HOST_PATTERN,
};

export const N8N_HOST_INPUT: PlatformInput = {
  id: 'host',
  label: 'n8n host name',
  placeholder: 'n8n.example.com',
  pattern: PUBLIC_HOST_PATTERN,
};

export const SOURCEGRAPH_HOST_INPUT: PlatformInput = {
  id: 'host',
  label: 'Sourcegraph host name',
  placeholder: 'sourcegraph.example.com',
  pattern: PUBLIC_HOST_PATTERN,
};

export const STRAPI_HOST_INPUT: PlatformInput = {
  id: 'host',
  label: 'Strapi host name',
  placeholder: 'cms.example.com',
  pattern: PUBLIC_HOST_PATTERN,
};
