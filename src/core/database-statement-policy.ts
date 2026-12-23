export type DatabaseStatementClass =
  'read' | 'write' | 'ddl' | 'admin' | 'shell-file' | 'ambiguous';

export interface ClassifiedDatabaseStatement {
  readonly classification: DatabaseStatementClass;
  readonly normalizedVerb: string;
  readonly statementCount: number;
}

const shellFilePattern =
  /\b(?:copy\s+.*\s+(?:to|from)\s+program|into\s+outfile|load_file|pg_read_file|pg_write_file|xp_cmdshell|sys_exec|system\s*\(|load\s+data\s+infile|attach\s+database|install\s+extension|lo_import|lo_export|dblink\w*|pg_ls_dir|pg_read_binary_file|pg_stat_file|writefile|readfile|load_extension)\b/iu;
const adminPattern =
  /\b(?:alter\s+(?:system|user|role)|create\s+(?:user|role|extension)|drop\s+(?:user|role|database)|grant|revoke|shutdown|vacuum\s+full|flush\s+privileges|set_config|pg_terminate_backend|pg_cancel_backend|pg_reload_conf|pg_rotate_logfile|pg_switch_wal|pg_promote)\b/iu;
const readVerbs = new Set(['SELECT', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'PRAGMA']);
const writeVerbs = new Set(['INSERT', 'UPDATE', 'DELETE', 'REPLACE', 'UPSERT', 'MERGE']);
const ddlVerbs = new Set(['CREATE', 'ALTER', 'DROP', 'TRUNCATE', 'RENAME']);

/**
 * `maskQuoted`/`lexicalStatements` only understand SQL-standard doubled-quote
 * escaping (`''`, `""`, `` `` ``). Postgres dollar-quoting (`$tag$...$tag$`),
 * its `E'...'`/`e'...'` backslash-escape strings, and MySQL-style
 * backslash-escaped quotes all let a real string's boundaries fall somewhere
 * that naive pairing cannot find — a parser differential that could hide a
 * live write/DDL verb inside what this module thinks is masked text. Any of
 * these patterns fails the statement closed as ambiguous instead of trusting
 * the mask. A dollar-quote tag's own character set isn't matched directly —
 * Postgres allows non-ASCII identifier letters in it — so instead any `$`
 * not immediately followed by a digit (a `$1`-style positional parameter,
 * the one legitimate use of `$` this module must not flag) is risky.
 */
const riskyQuotingPattern = /\$(?!\d)|\b[Ee]'|\\['"`]/u;

function lexicalStatements(sql: string): string[] {
  const lexicalToken =
    /'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|--[^\r\n]*|\/\*[\s\S]*?\*\/|;/gu;
  const masked = sql.replace(lexicalToken, (token) =>
    token === ';' ? token : ' '.repeat(token.length),
  );
  if (/['"`]|\/\*/u.test(masked)) return [];
  const sanitized = sql.replace(lexicalToken, (token) =>
    token.startsWith('--') || token.startsWith('/*') ? ' '.repeat(token.length) : token,
  );
  const statements: string[] = [];
  let start = 0;
  for (let index = masked.indexOf(';'); index >= 0; index = masked.indexOf(';', start)) {
    const statement = sanitized.slice(start, index).trim();
    if (statement.length > 0) statements.push(statement);
    start = index + 1;
  }
  const remainder = sanitized.slice(start).trim();
  if (remainder.length > 0) statements.push(remainder);
  return statements;
}

/** Blanks quoted identifiers and string literals so their text can never be read as SQL keywords or parentheses. */
function maskQuoted(statement: string): string {
  return statement.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`/gu, (token) =>
    ' '.repeat(token.length),
  );
}

function writeOrDdlWord(words: readonly string[]): string | undefined {
  return words.find((word) => writeVerbs.has(word) || ddlVerbs.has(word));
}

/**
 * A `WITH` statement's own verb is never read off the raw token stream's
 * first match: a write or DDL verb anywhere in it — including inside a CTE
 * body, which some dialects allow to run as a data-modifying CTE, e.g.
 * `WITH deleted AS (DELETE FROM t RETURNING id) SELECT * FROM deleted` —
 * fails the statement closed as that write/DDL, even though a read verb
 * appears outside every paren. Only once no write/DDL verb exists anywhere
 * does the first read verb *outside every CTE body's parentheses* decide it,
 * so `WITH x AS (SELECT 1) INSERT ...` still reads as a write rather than
 * the `SELECT` inside its CTE.
 */
function effectiveVerb(statement: string): string {
  const masked = maskQuoted(statement);
  const tokens = masked.toUpperCase().match(/[A-Z_]+|[()]/gu) ?? [];
  const words = tokens.filter((token) => token !== '(' && token !== ')');
  const first = words[0] ?? '';
  // EXPLAIN ANALYZE runs what it explains, and `SELECT ... INTO` creates a table: neither is a read.
  if (first === 'EXPLAIN') return writeOrDdlWord(words) ?? first;
  if (first === 'SELECT' && words.includes('INTO')) return 'CREATE';
  return first === 'WITH' ? withVerb(tokens, words) : first;
}

function withVerb(tokens: readonly string[], words: readonly string[]): string {
  const changing = writeOrDdlWord(words);
  if (changing !== undefined) return changing;
  let depth = 0;
  for (const token of tokens) {
    if (token === '(') depth += 1;
    else if (token === ')') depth -= 1;
    else if (depth === 0 && readVerbs.has(token)) return token;
  }
  return '';
}

const AMBIGUOUS: ClassifiedDatabaseStatement = {
  classification: 'ambiguous',
  normalizedVerb: '',
  statementCount: 1,
};

/** The statement is already known to be one; what class its verb and text put it in. */
function classifyOne(statement: string): ClassifiedDatabaseStatement {
  const verb = effectiveVerb(statement);
  const done = (classification: DatabaseStatementClass): ClassifiedDatabaseStatement => ({
    classification,
    normalizedVerb: verb,
    statementCount: 1,
  });
  if (shellFilePattern.test(statement)) return done('shell-file');
  // A pragma that assigns a value changes the database; one that only asks does not.
  if (adminPattern.test(statement) || (verb === 'PRAGMA' && maskQuoted(statement).includes('='))) {
    return done('admin');
  }
  if (readVerbs.has(verb)) return done('read');
  if (writeVerbs.has(verb)) return done('write');
  return done(ddlVerbs.has(verb) ? 'ddl' : 'ambiguous');
}

export function classifyDatabaseStatement(sql: string): ClassifiedDatabaseStatement {
  if (sql.length === 0 || sql.length > 1_048_576 || sql.includes('\0'))
    return { ...AMBIGUOUS, statementCount: 0 };
  // psql runs a program after a backslash outside quotes (`\!`), and reads more meta-commands the same way.
  if (riskyQuotingPattern.test(sql) || maskQuoted(sql).includes('\\')) return AMBIGUOUS;
  const statements = lexicalStatements(sql);
  if (statements.length !== 1) return { ...AMBIGUOUS, statementCount: statements.length };
  return classifyOne(statements[0] ?? '');
}
