import { describe, expect, it } from 'vitest';

import { classifyDatabaseStatement } from '../../src/core/database-statement-policy';

describe('classifyDatabaseStatement', () => {
  it('classifies read statements', () => {
    expect(classifyDatabaseStatement('SELECT * FROM users')).toEqual({
      classification: 'read',
      normalizedVerb: 'SELECT',
      statementCount: 1,
    });
    expect(classifyDatabaseStatement('EXPLAIN SELECT 1')).toEqual({
      classification: 'read',
      normalizedVerb: 'EXPLAIN',
      statementCount: 1,
    });
  });

  it('classifies write statements', () => {
    expect(classifyDatabaseStatement('INSERT INTO users (id) VALUES (1)')).toEqual({
      classification: 'write',
      normalizedVerb: 'INSERT',
      statementCount: 1,
    });
    expect(classifyDatabaseStatement('UPDATE users SET name = 1')).toEqual({
      classification: 'write',
      normalizedVerb: 'UPDATE',
      statementCount: 1,
    });
  });

  it('classifies ddl statements', () => {
    expect(classifyDatabaseStatement('CREATE TABLE foo (id INT)')).toEqual({
      classification: 'ddl',
      normalizedVerb: 'CREATE',
      statementCount: 1,
    });
    expect(classifyDatabaseStatement('TRUNCATE TABLE foo')).toEqual({
      classification: 'ddl',
      normalizedVerb: 'TRUNCATE',
      statementCount: 1,
    });
  });

  it('classifies admin statements', () => {
    expect(classifyDatabaseStatement('GRANT ALL ON foo TO bar').classification).toBe('admin');
    expect(classifyDatabaseStatement('ALTER SYSTEM SET foo = 1').classification).toBe('admin');
    expect(classifyDatabaseStatement('DROP USER bar').classification).toBe('admin');
  });

  it('classifies shell-file statements', () => {
    expect(
      classifyDatabaseStatement("SELECT * FROM foo INTO OUTFILE '/tmp/x'").classification,
    ).toBe('shell-file');
    expect(classifyDatabaseStatement("EXEC xp_cmdshell 'dir'").classification).toBe('shell-file');
    expect(classifyDatabaseStatement("SELECT load_file('/etc/passwd')").classification).toBe(
      'shell-file',
    );
  });

  it('classifies unrecognized verbs as ambiguous', () => {
    expect(classifyDatabaseStatement('VACUUM foo')).toEqual({
      classification: 'ambiguous',
      normalizedVerb: 'VACUUM',
      statementCount: 1,
    });
  });

  it('rejects empty, oversized or embedded-NUL input as ambiguous', () => {
    expect(classifyDatabaseStatement('')).toEqual({
      classification: 'ambiguous',
      normalizedVerb: '',
      statementCount: 0,
    });
    expect(classifyDatabaseStatement('SELECT 1\0')).toEqual({
      classification: 'ambiguous',
      normalizedVerb: '',
      statementCount: 0,
    });
    expect(classifyDatabaseStatement('SELECT 1'.padEnd(1_048_577, ' '))).toEqual({
      classification: 'ambiguous',
      normalizedVerb: '',
      statementCount: 0,
    });
  });

  it('treats a multi-statement injection attempt as ambiguous, not read', () => {
    const result = classifyDatabaseStatement('SELECT 1; DROP TABLE x');
    expect(result.classification).toBe('ambiguous');
    expect(result.classification).not.toBe('read');
    expect(result.statementCount).toBe(2);
  });

  it('treats multiple benign statements as ambiguous too', () => {
    const result = classifyDatabaseStatement('SELECT 1; SELECT 2;');
    expect(result.classification).toBe('ambiguous');
    expect(result.statementCount).toBe(2);
  });

  it('is unaffected by a semicolon hidden inside a string literal or quoted identifier', () => {
    expect(classifyDatabaseStatement("SELECT * FROM foo WHERE name = 'a;b'")).toEqual({
      classification: 'read',
      normalizedVerb: 'SELECT',
      statementCount: 1,
    });
    expect(classifyDatabaseStatement('SELECT * FROM "weird;table"')).toEqual({
      classification: 'read',
      normalizedVerb: 'SELECT',
      statementCount: 1,
    });
  });

  it('strips a semicolon hidden inside a line or block comment instead of splitting on it', () => {
    // The comment (and anything inside it, including ';') is masked out before statement
    // splitting, so this remains a single, safe "SELECT 1" read statement.
    expect(classifyDatabaseStatement('SELECT 1 -- ; DROP TABLE x\n')).toEqual({
      classification: 'read',
      normalizedVerb: 'SELECT',
      statementCount: 1,
    });
    expect(classifyDatabaseStatement('SELECT /* ; */ 1')).toEqual({
      classification: 'read',
      normalizedVerb: 'SELECT',
      statementCount: 1,
    });
  });

  it('matches shell/admin patterns case-insensitively', () => {
    expect(classifyDatabaseStatement("exec Xp_CmdShell 'dir'").classification).toBe('shell-file');
    expect(classifyDatabaseStatement('grant all on foo to bar').classification).toBe('admin');
    expect(classifyDatabaseStatement('select * from foo').classification).toBe('read');
  });

  it('resolves the verb of a CTE-prefixed write (WITH ... INSERT) when no read/write verb precedes it', () => {
    // effectiveVerb() tracks paren depth across a leading WITH and returns the first read/write/DDL
    // verb found OUTSIDE every CTE body -- so a body with no verb of its own lets the outer INSERT
    // be found as the (only) candidate.
    expect(
      classifyDatabaseStatement('WITH recent AS (TABLE foo) INSERT INTO bar SELECT * FROM recent'),
    ).toEqual({
      classification: 'write',
      normalizedVerb: 'INSERT',
      statementCount: 1,
    });
  });

  it('resolves the verb of a CTE-prefixed read (WITH ... SELECT)', () => {
    expect(
      classifyDatabaseStatement('WITH recent AS (SELECT id FROM foo) SELECT * FROM recent'),
    ).toEqual({
      classification: 'read',
      normalizedVerb: 'SELECT',
      statementCount: 1,
    });
  });

  it('resolves the outer verb of a CTE write even when the CTE body itself reads, instead of misreading it as a read', () => {
    // A read verb used inside the CTE body must never shadow the outer statement's own write verb
    // -- that would let a write disguise itself as read-only and bypass a read-only policy gate.
    expect(
      classifyDatabaseStatement(
        'WITH recent AS (SELECT id FROM foo) INSERT INTO bar (id) SELECT id FROM recent',
      ),
    ).toEqual({
      classification: 'write',
      normalizedVerb: 'INSERT',
      statementCount: 1,
    });
  });

  it('never classifies a CTE-prefixed DELETE or UPDATE as read, regardless of what the CTE body reads', () => {
    expect(classifyDatabaseStatement('WITH x AS (SELECT 1) DELETE FROM t')).toEqual({
      classification: 'write',
      normalizedVerb: 'DELETE',
      statementCount: 1,
    });
    expect(classifyDatabaseStatement("WITH x AS (SELECT 1) UPDATE t SET name = 'y'")).toEqual({
      classification: 'write',
      normalizedVerb: 'UPDATE',
      statementCount: 1,
    });
  });

  it('treats a WITH clause with no recognizable read/write verb as ambiguous', () => {
    expect(classifyDatabaseStatement('WITH recent AS (TABLE foo) VACUUM recent')).toEqual({
      classification: 'ambiguous',
      normalizedVerb: '',
      statementCount: 1,
    });
  });

  it('fails a data-modifying CTE closed as its write, even though the outer statement only reads', () => {
    // Postgres and others let a CTE body itself run DELETE/UPDATE/INSERT (optionally with
    // RETURNING); the write executes from inside the parens regardless of what the statement
    // that follows does with the result, so it must never be shadowed by a trailing read verb.
    expect(
      classifyDatabaseStatement(
        'WITH deleted AS (DELETE FROM t RETURNING id) SELECT * FROM deleted',
      ),
    ).toEqual({
      classification: 'write',
      normalizedVerb: 'DELETE',
      statementCount: 1,
    });
    expect(
      classifyDatabaseStatement(
        'WITH moved AS (UPDATE t SET archived = true RETURNING id) SELECT count(*) FROM moved',
      ),
    ).toEqual({
      classification: 'write',
      normalizedVerb: 'UPDATE',
      statementCount: 1,
    });
    expect(
      classifyDatabaseStatement(
        'WITH added AS (INSERT INTO t (id) VALUES (1) RETURNING id) SELECT * FROM added',
      ),
    ).toEqual({
      classification: 'write',
      normalizedVerb: 'INSERT',
      statementCount: 1,
    });
  });

  it('fails closed as ambiguous on quoting this module cannot safely mask, rather than trust a possibly-wrong boundary', () => {
    // Dollar-quoting, E'/e' escape strings, and backslash-escaped quotes all let a real
    // string's boundary fall somewhere the SQL-standard doubled-quote mask cannot find --
    // a parser differential that could hide a live write/DDL verb inside "masked" text.
    expect(classifyDatabaseStatement('SELECT $tag$ anything $tag$ FROM foo').classification).toBe(
      'ambiguous',
    );
    expect(classifyDatabaseStatement('SELECT $$ anything $$ FROM foo').classification).toBe(
      'ambiguous',
    );
    expect(
      classifyDatabaseStatement("SELECT * FROM foo WHERE name = E'a\\'b'").classification,
    ).toBe('ambiguous');
    expect(
      classifyDatabaseStatement("SELECT * FROM foo WHERE name = e'a\\'b'").classification,
    ).toBe('ambiguous');
    expect(classifyDatabaseStatement("SELECT * FROM foo WHERE name = 'a\\'b'").classification).toBe(
      'ambiguous',
    );
    // A tag using a non-ASCII identifier letter is still risky even though it is not
    // literally [A-Za-z_] -- the rule is "any $ not followed by a digit", not a tag allowlist.
    expect(classifyDatabaseStatement('SELECT $é$ anything $é$ FROM foo').classification).toBe(
      'ambiguous',
    );
  });

  it('does not flag a $N positional parameter as risky quoting', () => {
    expect(classifyDatabaseStatement('SELECT * FROM foo WHERE id = $1')).toEqual({
      classification: 'read',
      normalizedVerb: 'SELECT',
      statementCount: 1,
    });
    expect(classifyDatabaseStatement('UPDATE foo SET name = $1 WHERE id = $2')).toEqual({
      classification: 'write',
      normalizedVerb: 'UPDATE',
      statementCount: 1,
    });
  });

  it('never lets a keyword-shaped string literal forge a verb or unbalance paren depth', () => {
    // "DELETE" inside the literal must not be read as a verb, and the stray "(" inside the
    // literal must not be counted as opening a real paren that corrupts depth tracking.
    expect(
      classifyDatabaseStatement(
        "WITH x AS (SELECT 1) SELECT * FROM x WHERE note = 'DELETE ( this'",
      ),
    ).toEqual({
      classification: 'read',
      normalizedVerb: 'SELECT',
      statementCount: 1,
    });
  });
});
