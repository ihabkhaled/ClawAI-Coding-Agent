import { createHash, randomUUID } from 'node:crypto';

import { z } from 'zod';

import { redactConnectionSecrets } from '../core/database-secret-redaction';
import { redactText } from '../core/redaction';

import { classifyForEngine } from './database-engine-classifier';
import { NO_READ_ONLY_MODE_REASON } from './database-engine-clients.constants';
import { readOnlySession } from './database-read-only-session';

import type { DatabaseStatementClass } from '../core/database-statement-policy';
import type { DatabaseProfileMetadata, DatabaseProfileVault } from './database-profile-vault';

const databaseRequestSchema = z
  .object({
    profileId: z.string().min(8).max(200),
    operation: z.enum(['introspect', 'query', 'explain', 'migration-dry-run', 'migration-apply']),
    statement: z.string().min(1).max(1_048_576),
    rowLimit: z.number().int().min(1).max(10_000).default(500),
    timeoutMs: z.number().int().min(100).max(600_000).default(30_000),
    outputLimitBytes: z.number().int().min(1_024).max(8_388_608).default(1_048_576),
    backupAcknowledged: z.boolean().default(false),
  })
  .strict();

export type DatabaseRequest = z.infer<typeof databaseRequestSchema>;

export interface DatabaseImpactReceipt {
  readonly receiptId: string;
  readonly profileId: string;
  readonly engine: DatabaseProfileMetadata['engine'];
  readonly environment: DatabaseProfileMetadata['environment'];
  readonly classification: DatabaseStatementClass;
  readonly statementHash: string;
  readonly dryRun: boolean;
  readonly rollback: string;
  readonly output: string;
  readonly truncated: boolean;
}

export interface DatabaseAdapter {
  readonly engines: readonly DatabaseProfileMetadata['engine'][];
  execute(
    profile: DatabaseProfileMetadata,
    connection: string,
    request: DatabaseRequest,
    statement: string,
    signal?: AbortSignal,
  ): Promise<{ readonly output: string; readonly truncated: boolean }>;
}

interface DatabaseApprovalPort {
  approveWrite(
    profile: DatabaseProfileMetadata,
    classification: DatabaseStatementClass,
    statementHash: string,
    backupAcknowledged: boolean,
    signal: AbortSignal | undefined,
    /** The operation and the statement as they will be sent. */
    request: Pick<DatabaseRequest, 'operation' | 'statement'> & {
      /** Set when the statement is asked about although it reads: the engine has no read-only mode. */
      readonly reason?: typeof NO_READ_ONLY_MODE_REASON;
    },
  ): Promise<boolean>;
  productionWritesEnabled(): boolean;
}

const sensitiveColumnPattern =
  /(?:password|passwd|secret|token|api[-_]?key|credential|private[-_]?key)/iu;

function redactSensitiveColumns(output: string): string {
  return redactText(
    output
      .split(/\r?\n/u)
      .map((line) => {
        const separator = line.includes('\t') ? '\t' : line.includes(',') ? ',' : undefined;
        if (separator === undefined) return line;
        return line
          .split(separator)
          .map((value) => (sensitiveColumnPattern.test(value) ? '[REDACTED]' : value))
          .join(separator);
      })
      .join('\n'),
  );
}

export class DatabaseWorkbenchService {
  constructor(
    private readonly profiles: DatabaseProfileVault,
    private readonly adapters: readonly DatabaseAdapter[],
    private readonly approvals: DatabaseApprovalPort,
  ) {}

  async execute(candidate: unknown, signal?: AbortSignal): Promise<DatabaseImpactReceipt> {
    const request = databaseRequestSchema.parse(candidate);
    const profile = this.profiles.list().find((item) => item.profileId === request.profileId);
    if (profile === undefined) throw new Error('Database profile is unavailable');
    const classified = classifyForEngine(profile.engine, request.statement);
    if (['ambiguous', 'admin', 'shell-file'].includes(classified.classification))
      throw new Error(`Database statement class is blocked: ${classified.classification}`);
    const write = classified.classification === 'write' || classified.classification === 'ddl';
    // With no server-side read-only mode our reading of the text is all that says "read": ask every time.
    const unguardedRead = !write && readOnlySession(profile.engine) === undefined;
    const statementHash = `sha256:${createHash('sha256').update(request.statement).digest('hex')}`;
    if (write || unguardedRead)
      await this.authorize(
        profile,
        classified.classification,
        statementHash,
        request,
        write,
        signal,
      );
    const adapter = this.adapters.find((item) => item.engines.includes(profile.engine));
    if (adapter === undefined)
      throw new Error(`Database adapter prerequisite is unavailable: ${profile.engine}`);
    const connection = await this.profiles.resolve(profile.profileId);
    const dryRun = request.operation === 'migration-dry-run';
    const normalizedStatement = `${request.statement.replace(/;\s*$/u, '')};`;
    const statement =
      write && dryRun ? `BEGIN;\n${normalizedStatement}\nROLLBACK;` : normalizedStatement;
    const result = await adapter.execute(profile, connection, request, statement, signal);
    return {
      receiptId: `database:${randomUUID()}`,
      profileId: profile.profileId,
      engine: profile.engine,
      environment: profile.environment,
      classification: classified.classification,
      statementHash,
      dryRun,
      rollback: this.rollbackGuidance(write, dryRun),
      output: redactSensitiveColumns(redactConnectionSecrets(result.output, connection)).slice(
        0,
        request.outputLimitBytes,
      ),
      truncated: result.truncated || result.output.length > request.outputLimitBytes,
    };
  }

  private rollbackGuidance(write: boolean, dryRun: boolean): string {
    if (!write) return 'No database mutation was performed.';
    return dryRun
      ? 'Transaction rolled back after validation.'
      : 'Restore the acknowledged backup or apply a reviewed compensating migration.';
  }

  private async authorize(
    profile: DatabaseProfileMetadata,
    classification: DatabaseStatementClass,
    statementHash: string,
    request: DatabaseRequest,
    write: boolean,
    signal?: AbortSignal,
  ): Promise<void> {
    if (write && profile.environment === 'production' && !this.approvals.productionWritesEnabled())
      throw new Error('Production database writes are disabled');
    const approved = await this.approvals.approveWrite(
      profile,
      classification,
      statementHash,
      request.backupAcknowledged,
      signal,
      write ? request : { ...request, reason: NO_READ_ONLY_MODE_REASON },
    );
    if (!approved)
      throw new Error(
        write ? 'Database write was not approved' : 'Database statement was not approved',
      );
    if (write && profile.environment === 'production' && !request.backupAcknowledged)
      throw new Error('Production write requires backup acknowledgement');
  }
}

export { DocumentCliDatabaseAdapter, SqlCliDatabaseAdapter } from './database-cli-adapters';
