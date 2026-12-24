/**
 * The command-line clients that can reach a database. Any one of them on PATH lets the database tool be
 * offered (when a profile is saved). `curl` is left out on purpose: it is on every machine, so it says
 * nothing about a search engine being reachable.
 */
export const DATABASE_CLIENT_PROGRAMS: readonly string[] = [
  'psql',
  'mysql',
  'mariadb',
  'sqlite3',
  'sqlcmd',
  'mongosh',
  'redis-cli',
  'cockroach',
  'cypher-shell',
  'sqlplus',
];
