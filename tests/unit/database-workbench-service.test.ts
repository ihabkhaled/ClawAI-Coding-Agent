import { describe, expect, it, vi } from 'vitest';

import { DatabaseWorkbenchService } from '../../src/services/database-workbench-service';

import type {
  DatabaseProfileMetadata,
  DatabaseProfileVault,
} from '../../src/services/database-profile-vault';
import type { DatabaseAdapter } from '../../src/services/database-workbench-service';

const writeStatement = "UPDATE users SET name = 'x' WHERE id = 1";

function profile(overrides: Partial<DatabaseProfileMetadata> = {}): DatabaseProfileMetadata {
  return {
    profileId: 'profile-00000001',
    label: 'Primary',
    engine: 'postgresql',
    environment: 'production',
    hostLabel: 'db.internal',
    databaseLabel: 'app',
    ...overrides,
  };
}

function vault(metadata: DatabaseProfileMetadata): DatabaseProfileVault {
  return {
    list: vi.fn(() => [metadata]),
    resolve: vi.fn(async () => 'postgresql://user:pass@db.internal:5432/app'),
  } as unknown as DatabaseProfileVault;
}

function adapter() {
  const execute = vi.fn(async () => ({ output: 'OK', truncated: false }));
  const port: DatabaseAdapter = {
    engines: ['postgresql'],
    execute,
  };
  return { port, execute };
}

function approvals(options: { productionWritesEnabled: boolean; approveWrite?: boolean }) {
  return {
    productionWritesEnabled: vi.fn(() => options.productionWritesEnabled),
    approveWrite: vi.fn(async () => options.approveWrite ?? true),
  };
}

describe('DatabaseWorkbenchService', () => {
  it('refuses a production write when production writes are disabled', async () => {
    const metadata = profile();
    const { port } = adapter();
    const service = new DatabaseWorkbenchService(
      vault(metadata),
      [port],
      approvals({ productionWritesEnabled: false }),
    );

    await expect(
      service.execute({
        profileId: metadata.profileId,
        operation: 'query',
        statement: writeStatement,
        backupAcknowledged: true,
      }),
    ).rejects.toThrow(/production database writes are disabled/iu);
  });

  it('allows a production write once production writes are enabled and backup is acknowledged', async () => {
    const metadata = profile();
    const { port, execute } = adapter();
    const service = new DatabaseWorkbenchService(
      vault(metadata),
      [port],
      approvals({ productionWritesEnabled: true }),
    );

    const receipt = await service.execute({
      profileId: metadata.profileId,
      operation: 'query',
      statement: writeStatement,
      backupAcknowledged: true,
    });

    expect(receipt.classification).toBe('write');
    expect(execute).toHaveBeenCalled();
  });

  it('refuses a production write with no backup acknowledgement even when the guard passes', async () => {
    const metadata = profile();
    const { port } = adapter();
    const service = new DatabaseWorkbenchService(
      vault(metadata),
      [port],
      approvals({ productionWritesEnabled: true }),
    );

    await expect(
      service.execute({
        profileId: metadata.profileId,
        operation: 'query',
        statement: writeStatement,
        backupAcknowledged: false,
      }),
    ).rejects.toThrow(/backup acknowledgement/iu);
  });

  it('refuses a write that the approval port declines even when the production guard passes', async () => {
    const metadata = profile();
    const { port } = adapter();
    const service = new DatabaseWorkbenchService(
      vault(metadata),
      [port],
      approvals({ productionWritesEnabled: true, approveWrite: false }),
    );

    await expect(
      service.execute({
        profileId: metadata.profileId,
        operation: 'query',
        statement: writeStatement,
        backupAcknowledged: true,
      }),
    ).rejects.toThrow(/was not approved/iu);
  });

  it('does not block a non-production connection write with the production guard', async () => {
    const metadata = profile({ environment: 'local' });
    const { port, execute } = adapter();
    const approvalPort = approvals({ productionWritesEnabled: false });
    const service = new DatabaseWorkbenchService(vault(metadata), [port], approvalPort);

    const receipt = await service.execute({
      profileId: metadata.profileId,
      operation: 'query',
      statement: writeStatement,
      backupAcknowledged: false,
    });

    expect(receipt.classification).toBe('write');
    expect(execute).toHaveBeenCalled();
    expect(approvalPort.productionWritesEnabled).not.toHaveBeenCalled();
  });
});
