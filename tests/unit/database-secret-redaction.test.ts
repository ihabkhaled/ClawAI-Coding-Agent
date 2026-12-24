import { describe, expect, it } from 'vitest';

import { redactConnectionSecrets } from '../../src/core/database-secret-redaction';

const connection = 'postgresql://reporter:s%40fe%2Fpw9@db.internal:5432/app';

describe('redactConnectionSecrets', () => {
  it('removes the whole connection string', () => {
    const text = `could not connect to ${connection} today`;
    expect(redactConnectionSecrets(text, connection)).not.toContain('db.internal:5432');
  });

  it('removes the password as typed, decoded and percent-encoded', () => {
    const text = 'a s%40fe%2Fpw9 b s@fe/pw9 c s%40fe%2Fpw9';
    const cleaned = redactConnectionSecrets(text, connection);
    expect(cleaned).not.toContain('s%40fe');
    expect(cleaned).not.toContain('s@fe/pw9');
  });

  it('removes the user:password pair', () => {
    const cleaned = redactConnectionSecrets('login reporter:s@fe/pw9 failed', connection);
    expect(cleaned).not.toContain('s@fe/pw9');
    expect(cleaned).not.toContain('reporter:');
  });

  it('removes any scheme://user:pass@ shape, even one that is not this connection', () => {
    const cleaned = redactConnectionSecrets('see mysql://other:hunter22@host:3306/x', connection);
    expect(cleaned).not.toContain('hunter22');
    expect(cleaned).toContain('mysql://[REDACTED]@host:3306/x');
  });

  it('keeps the user name unless asked, because it is also ordinary data', () => {
    expect(redactConnectionSecrets('current_user: reporter', connection)).toContain('reporter');
    expect(
      redactConnectionSecrets('role reporter missing', connection, { includeUser: true }),
    ).not.toContain('reporter');
  });

  it('leaves text alone when the connection has no credentials and is not a URL', () => {
    expect(redactConnectionSecrets('plain text', 'C:/data/app.db')).toBe('plain text');
    expect(redactConnectionSecrets('plain text', '')).toBe('plain text');
  });

  it('survives a broken percent sequence in the password', () => {
    const odd = 'mysql://u:100%@h:3306/d';
    expect(redactConnectionSecrets('pw 100% here', odd)).not.toContain('100%');
  });
});
