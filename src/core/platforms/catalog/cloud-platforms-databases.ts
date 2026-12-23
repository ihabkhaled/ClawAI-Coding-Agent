import type { PlatformEntry } from '../platform-catalog.types';

const DATABASE_HOST = '^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$';
const USER_NAME = '^[A-Za-z0-9_][A-Za-z0-9_.@-]{0,127}$';
const DATABASE_NAME = '^[A-Za-z0-9_][A-Za-z0-9_-]{0,127}$';
const PORT = '^[0-9]{1,5}$';
/** A token goes to this address, so plain http is allowed for this computer only. */
const SECURE_SITE =
  '^(?:https://[A-Za-z0-9.-]+|http://(?:localhost|127\\.0\\.0\\.1))(?::[0-9]{1,5})?$';

/** Databases the user connects to with their own address or key. */
export const DATABASE_PLATFORMS: readonly PlatformEntry[] = [
  {
    id: 'postgresql',
    name: 'PostgreSQL',
    category: 'database',
    summary: 'Explore and query a PostgreSQL database in read-only mode. Needs uv.',
    publisher: 'community',
    transport: {
      kind: 'stdio',
      command: 'uvx',
      args: ['postgres-mcp@0.3.0', '--access-mode=restricted'],
    },
    signIn: {
      kind: 'token',
      placement: { in: 'env', name: 'DATABASE_URI' },
      createUrl: 'https://www.postgresql.org/docs/current/libpq-connect.html',
    },
    docsUrl: 'https://github.com/crystaldba/postgres-mcp',
    checkedOn: '2026-12-23',
  },
  {
    id: 'postgresql-docs',
    name: 'Tiger Data (Timescale) Docs',
    category: 'database',
    summary:
      'Search the PostgreSQL, TimescaleDB and PostGIS manuals. Read-only, no account needed.',
    publisher: 'vendor',
    transport: { kind: 'http', url: 'https://mcp.tigerdata.com/docs' },
    signIn: { kind: 'none' },
    docsUrl: 'https://github.com/timescale/pg-aiguide',
    checkedOn: '2026-12-23',
  },
  {
    id: 'mysql',
    name: 'MySQL',
    category: 'database',
    summary: 'Explore and query a MySQL database. Inserts, updates and deletes are off by default.',
    publisher: 'community',
    transport: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@benborla29/mcp-server-mysql@2.0.9'],
      env: {
        MYSQL_HOST: '{host}',
        MYSQL_PORT: '{port}',
        MYSQL_USER: '{user}',
        MYSQL_DB: '{database}',
      },
    },
    signIn: {
      kind: 'token',
      placement: { in: 'env', name: 'MYSQL_PASS' },
      createUrl: 'https://dev.mysql.com/doc/refman/8.4/en/creating-accounts.html',
    },
    inputs: [
      {
        id: 'host',
        label: 'Server host',
        placeholder: '127.0.0.1',
        pattern: DATABASE_HOST,
      },
      {
        id: 'port',
        label: 'Port',
        placeholder: '3306',
        pattern: PORT,
      },
      {
        id: 'user',
        label: 'User name',
        placeholder: 'reader',
        pattern: USER_NAME,
      },
      {
        id: 'database',
        label: 'Database',
        placeholder: 'shop',
        pattern: DATABASE_NAME,
      },
    ],
    docsUrl: 'https://github.com/benborla/mcp-server-mysql',
    checkedOn: '2026-12-23',
  },
  {
    id: 'mongodb',
    name: 'MongoDB',
    category: 'database',
    summary: 'Explore and query a MongoDB or Atlas database in read-only mode.',
    publisher: 'vendor',
    transport: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', 'mongodb-mcp-server@3.6.0', '--readOnly'],
    },
    signIn: {
      kind: 'token',
      placement: { in: 'env', name: 'MDB_MCP_CONNECTION_STRING' },
      createUrl: 'https://www.mongodb.com/docs/manual/reference/connection-string/',
    },
    docsUrl: 'https://github.com/mongodb-js/mongodb-mcp-server',
    checkedOn: '2026-12-23',
  },
  {
    id: 'redis',
    name: 'Redis',
    category: 'database',
    summary:
      'Read and change data in Redis. Use a read-only Redis user to prevent changes. Needs uv.',
    publisher: 'vendor',
    transport: {
      kind: 'stdio',
      command: 'uvx',
      args: ['redis-mcp-server@0.5.1'],
      env: {
        REDIS_HOST: '{host}',
        REDIS_PORT: '{port}',
        REDIS_USERNAME: '{user}',
        REDIS_SSL: '{tls}',
      },
    },
    signIn: {
      kind: 'token',
      placement: { in: 'env', name: 'REDIS_PWD' },
      createUrl: 'https://redis.io/docs/latest/operate/oss_and_stack/management/security/acl/',
    },
    inputs: [
      {
        id: 'host',
        label: 'Server host',
        placeholder: '127.0.0.1',
        pattern: DATABASE_HOST,
      },
      {
        id: 'port',
        label: 'Port',
        placeholder: '6379',
        pattern: PORT,
      },
      {
        id: 'user',
        label: 'User name',
        placeholder: 'default',
        pattern: USER_NAME,
      },
      {
        id: 'tls',
        label: 'Encrypted connection (true or false)',
        placeholder: 'true',
        pattern: '^(?:true|false)$',
      },
    ],
    docsUrl: 'https://github.com/redis/mcp-redis',
    checkedOn: '2026-12-23',
  },
  {
    id: 'clickhouse',
    name: 'ClickHouse (self-managed)',
    category: 'database',
    summary: 'Explore and query a ClickHouse server over HTTPS. Read-only by default. Needs uv.',
    publisher: 'vendor',
    transport: {
      kind: 'stdio',
      command: 'uvx',
      args: ['mcp-clickhouse@0.10.0'],
      env: {
        CLICKHOUSE_HOST: '{host}',
        CLICKHOUSE_USER: '{user}',
      },
    },
    signIn: {
      kind: 'token',
      placement: { in: 'env', name: 'CLICKHOUSE_PASSWORD' },
      createUrl: 'https://clickhouse.com/docs/reference/statements/create/user',
    },
    inputs: [
      {
        id: 'host',
        label: 'Server host',
        placeholder: 'clickhouse.example.com',
        pattern: DATABASE_HOST,
      },
      {
        id: 'user',
        label: 'User name',
        placeholder: 'reader',
        pattern: USER_NAME,
      },
    ],
    docsUrl: 'https://github.com/ClickHouse/mcp-clickhouse',
    checkedOn: '2026-12-23',
  },
  {
    id: 'singlestore',
    name: 'SingleStore',
    category: 'database',
    summary: 'Manage SingleStore workspaces and run SQL. Signs in through your browser. Needs uv.',
    publisher: 'vendor',
    transport: {
      kind: 'stdio',
      command: 'uvx',
      args: ['singlestore-mcp-server@0.4.19', 'start'],
    },
    signIn: { kind: 'none' },
    docsUrl: 'https://github.com/singlestore-labs/mcp-server-singlestore',
    checkedOn: '2026-12-23',
  },
  {
    id: 'couchbase',
    name: 'Couchbase',
    category: 'database',
    summary: 'Explore Couchbase buckets and run queries in read-only mode. Needs uv.',
    publisher: 'vendor',
    transport: {
      kind: 'stdio',
      command: 'uvx',
      args: ['couchbase-mcp-server@1.1.1'],
      env: {
        CB_CONNECTION_STRING: '{url}',
        CB_USERNAME: '{user}',
        CB_MCP_READ_ONLY_MODE: 'true',
      },
    },
    signIn: {
      kind: 'token',
      placement: { in: 'env', name: 'CB_PASSWORD' },
      createUrl:
        'https://docs.couchbase.com/server/current/manage/manage-security/manage-users-and-roles.html',
    },
    inputs: [
      {
        id: 'url',
        label: 'Connection string',
        placeholder: 'couchbases://cb.example.com',
        pattern: '^(?:couchbases://[A-Za-z0-9.-]+|couchbase://(?:localhost|127\\.0\\.0\\.1))$',
      },
      {
        id: 'user',
        label: 'User name',
        placeholder: 'reader',
        pattern: USER_NAME,
      },
    ],
    docsUrl: 'https://github.com/couchbase/mcp-server-couchbase',
    checkedOn: '2026-12-23',
  },
  {
    id: 'neo4j',
    name: 'Neo4j',
    category: 'database',
    summary: 'Read the graph schema and run Cypher queries in read-only mode. Needs uv.',
    publisher: 'vendor',
    transport: {
      kind: 'stdio',
      command: 'uvx',
      args: ['neo4j-mcp-server@2.2.0'],
      env: {
        NEO4J_MCP_URI: '{url}',
        NEO4J_MCP_USERNAME: '{user}',
        NEO4J_MCP_DATABASE: '{database}',
        NEO4J_MCP_READ_ONLY: 'true',
      },
    },
    signIn: {
      kind: 'token',
      placement: { in: 'env', name: 'NEO4J_MCP_PASSWORD' },
      createUrl:
        'https://neo4j.com/docs/operations-manual/current/authentication-authorization/manage-users/',
    },
    inputs: [
      {
        id: 'url',
        label: 'Connection address',
        placeholder: 'neo4j+s://graph.example.com',
        pattern:
          '^(?:(?:neo4j|bolt)\\+s://[A-Za-z0-9.-]+|(?:neo4j|bolt)://(?:localhost|127\\.0\\.0\\.1))(?::[0-9]{1,5})?$',
      },
      {
        id: 'user',
        label: 'User name',
        placeholder: 'neo4j',
        pattern: USER_NAME,
      },
      {
        id: 'database',
        label: 'Database',
        placeholder: 'neo4j',
        pattern: DATABASE_NAME,
      },
    ],
    docsUrl: 'https://github.com/neo4j/mcp',
    checkedOn: '2026-12-23',
  },
  {
    id: 'opensearch',
    name: 'OpenSearch',
    category: 'database',
    summary: 'Search and inspect an OpenSearch cluster. Writing is off by default. Needs uv.',
    publisher: 'vendor',
    transport: {
      kind: 'stdio',
      command: 'uvx',
      args: ['opensearch-mcp-server-py@0.12.0'],
      env: {
        OPENSEARCH_URL: '{url}',
        OPENSEARCH_USERNAME: '{user}',
        OPENSEARCH_SETTINGS_ALLOW_WRITE: 'false',
      },
    },
    signIn: {
      kind: 'token',
      placement: { in: 'env', name: 'OPENSEARCH_PASSWORD' },
      createUrl: 'https://docs.opensearch.org/latest/security/access-control/users-roles/',
    },
    inputs: [
      {
        id: 'url',
        label: 'Cluster address',
        placeholder: 'https://search.example.com:9200',
        pattern: SECURE_SITE,
      },
      {
        id: 'user',
        label: 'User name',
        placeholder: 'reader',
        pattern: USER_NAME,
      },
    ],
    docsUrl: 'https://github.com/opensearch-project/opensearch-mcp-server-py',
    checkedOn: '2026-12-23',
  },
  {
    id: 'influxdb',
    name: 'InfluxDB 3',
    category: 'database',
    summary: 'Explore and query InfluxDB 3 with the read-only set of tools.',
    publisher: 'vendor',
    transport: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@influxdata/influxdb3-mcp-server@2.2.0'],
      env: {
        INFLUX_DB_INSTANCE_URL: '{url}',
        INFLUX_DB_PRODUCT_TYPE: '{product}',
        INFLUX_MCP_TOOL_PROFILE: 'readonly',
      },
    },
    signIn: {
      kind: 'token',
      placement: { in: 'env', name: 'INFLUX_DB_TOKEN' },
      createUrl: 'https://docs.influxdata.com/influxdb3/core/admin/tokens/',
    },
    inputs: [
      {
        id: 'url',
        label: 'Server address',
        placeholder: 'http://localhost:8181',
        pattern: SECURE_SITE,
      },
      {
        id: 'product',
        label: 'Product (core, enterprise or cloud-serverless)',
        placeholder: 'core',
        pattern: '^(?:core|enterprise|cloud-serverless)$',
      },
    ],
    docsUrl: 'https://github.com/influxdata/influxdb3_mcp_server',
    checkedOn: '2026-12-23',
  },
  {
    id: 'pinecone',
    name: 'Pinecone',
    category: 'database',
    summary:
      'Search Pinecone indexes and documentation. It can also create indexes and add records.',
    publisher: 'vendor',
    transport: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@pinecone-database/mcp@0.4.0'],
    },
    signIn: {
      kind: 'token',
      placement: { in: 'env', name: 'PINECONE_API_KEY' },
      createUrl: 'https://app.pinecone.io/organizations/-/keys',
    },
    docsUrl: 'https://docs.pinecone.io/guides/agents/mcp-server',
    checkedOn: '2026-12-23',
  },
  {
    id: 'qdrant',
    name: 'Qdrant',
    category: 'database',
    summary: 'Search a Qdrant collection in read-only mode. Needs uv.',
    publisher: 'vendor',
    transport: {
      kind: 'stdio',
      command: 'uvx',
      args: ['mcp-server-qdrant@0.9.0'],
      env: {
        QDRANT_URL: '{url}',
        COLLECTION_NAME: '{collection}',
        QDRANT_READ_ONLY: 'true',
      },
    },
    signIn: {
      kind: 'token',
      placement: { in: 'env', name: 'QDRANT_API_KEY' },
      createUrl: 'https://qdrant.tech/documentation/cloud/authentication/',
    },
    inputs: [
      {
        id: 'url',
        label: 'Server address with its port',
        placeholder: 'https://qdrant.example.com:6333',
        pattern: SECURE_SITE,
      },
      {
        id: 'collection',
        label: 'Collection',
        placeholder: 'my-collection',
        pattern: DATABASE_NAME,
      },
    ],
    docsUrl: 'https://github.com/qdrant/mcp-server-qdrant',
    checkedOn: '2026-12-23',
  },
  {
    id: 'weaviate',
    name: 'Weaviate',
    category: 'database',
    summary:
      'Search Weaviate collections. Use a read-only viewer key: Weaviate Cloud allows writing by default.',
    publisher: 'vendor',
    transport: { kind: 'http', url: 'https://{host}/v1/mcp' },
    signIn: {
      kind: 'token',
      placement: { in: 'bearer' },
      createUrl: 'https://docs.weaviate.io/cloud/manage-clusters/authentication',
    },
    inputs: [
      {
        id: 'host',
        label: 'Cluster host name',
        placeholder: 'my-cluster.weaviate.cloud',
        pattern: DATABASE_HOST,
      },
    ],
    docsUrl:
      'https://github.com/weaviate/docs/blob/main/docs/weaviate/configuration/mcp-server.mdx',
    checkedOn: '2026-12-23',
  },
];
