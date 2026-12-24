import { statSync } from 'node:fs';

import * as vscode from 'vscode';
import { z } from 'zod';

import { probeRuntimeHost } from '../../infrastructure/vscode-runtime-host-probe';
import { buildRuntimeCapabilityManifest } from '../../infrastructure/vscode-runtime-target-adapter';
import {
  connectionProblem,
  DATABASE_ENGINE_SCHEMES,
  profileLabels,
  type DatabaseInputProblem,
} from '../database-profile-input';
import { databaseProfileVault } from '../database-profile-vault';

import type { DatabaseProfileMetadata } from '../database-profile-vault';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

type Engine = DatabaseProfileMetadata['engine'];
type Environment = DatabaseProfileMetadata['environment'];

const ADD_COMMAND = 'clawAI.database.addProfile';
const REMOVE_COMMAND = 'clawAI.database.removeProfile';

const ENGINES: readonly { readonly engine: Engine; readonly name: string }[] = [
  { engine: 'postgresql', name: 'PostgreSQL' },
  { engine: 'mysql', name: 'MySQL' },
  { engine: 'mariadb', name: 'MariaDB' },
  { engine: 'sqlite', name: 'SQLite' },
  { engine: 'sqlserver', name: 'SQL Server' },
  { engine: 'mongodb', name: 'MongoDB' },
  { engine: 'redis', name: 'Redis' },
  { engine: 'oracle', name: 'Oracle' },
  { engine: 'cockroachdb', name: 'CockroachDB' },
  { engine: 'neo4j', name: 'Neo4j' },
  { engine: 'elasticsearch', name: 'Elasticsearch' },
  { engine: 'opensearch', name: 'OpenSearch' },
];

function environmentItems(): readonly {
  readonly environment: Environment;
  readonly label: string;
}[] {
  return [
    { environment: 'local', label: vscode.l10n.t('Local') },
    { environment: 'development', label: vscode.l10n.t('Development') },
    { environment: 'test', label: vscode.l10n.t('Test') },
    { environment: 'staging', label: vscode.l10n.t('Staging') },
    { environment: 'production', label: vscode.l10n.t('Production') },
  ];
}

function problemText(problem: DatabaseInputProblem, engine: Engine): string {
  if (problem === 'empty') return vscode.l10n.t('Enter the connection first.');
  if (problem === 'path') return vscode.l10n.t('Enter the path of an existing database file.');
  if (problem === 'scheme' && engine !== 'sqlite')
    return vscode.l10n.t(
      'The connection must start with one of: {0}',
      DATABASE_ENGINE_SCHEMES[engine].map((scheme) => `${scheme}://`).join(', '),
    );
  return vscode.l10n.t('This is not a valid connection.');
}

function isFile(candidate: string): boolean {
  try {
    return statSync(candidate).isFile();
  } catch {
    return false;
  }
}

/** Rebuilds the capability manifest so the tool appears or disappears as profiles come and go. */
function refreshCapabilities(host: FeatureHost): void {
  const version = z
    .object({ version: z.string() })
    .safeParse(host.context.extension.packageJSON as unknown);
  host.state.setCapabilityManifest(
    buildRuntimeCapabilityManifest(
      probeRuntimeHost(host.context, version.success ? version.data.version : '0.0.0'),
      { generatedAt: new Date().toISOString(), manifestId: `manifest:${Date.now().toString(36)}` },
    ),
  );
}

async function askConnection(engine: Engine, engineName: string): Promise<string | undefined> {
  return vscode.window.showInputBox({
    title: vscode.l10n.t('Add database connection'),
    prompt:
      engine === 'sqlite'
        ? vscode.l10n.t('Path of the {0} database file. The file is opened read-only.', engineName)
        : vscode.l10n.t(
            'Connection string for {0}. It is kept in the editor secret storage and never shown to the model. Production writes stay switched off.',
            engineName,
          ),
    password: engine !== 'sqlite',
    ignoreFocusOut: true,
    validateInput: (value) => {
      const problem = connectionProblem(engine, value, isFile);
      return problem === undefined ? undefined : problemText(problem, engine);
    },
  });
}

async function addProfile(host: FeatureHost): Promise<void> {
  if (!vscode.workspace.isTrusted) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t('Trust this workspace before adding a database connection.'),
    );
    return;
  }
  const engine = await vscode.window.showQuickPick(
    ENGINES.map((item) => ({ label: item.name, item })),
    {
      title: vscode.l10n.t('Add database connection'),
      placeHolder: vscode.l10n.t('Database engine'),
    },
  );
  if (engine === undefined) return;
  const environment = await vscode.window.showQuickPick(
    environmentItems().map((item) => ({ label: item.label, item })),
    {
      title: vscode.l10n.t('Add database connection'),
      placeHolder: vscode.l10n.t('Environment (production writes stay switched off)'),
    },
  );
  if (environment === undefined) return;
  const connection = await askConnection(engine.item.engine, engine.label);
  if (connection === undefined) return;
  const labels = profileLabels(engine.item.engine, connection);
  const label = await vscode.window.showInputBox({
    title: vscode.l10n.t('Add database connection'),
    prompt: vscode.l10n.t('Name of this connection'),
    value: `${engine.item.engine} ${labels.hostLabel}`.slice(0, 200),
    ignoreFocusOut: true,
    validateInput: (value) =>
      value.trim().length === 0 || value.length > 200
        ? vscode.l10n.t('Enter a name of up to 200 characters.')
        : undefined,
  });
  if (label === undefined) return;
  try {
    await databaseProfileVault(host.context).save(
      {
        label: label.trim(),
        engine: engine.item.engine,
        environment: environment.item.environment,
        ...labels,
      },
      connection.trim(),
    );
  } catch {
    void vscode.window.showErrorMessage(vscode.l10n.t('The database connection was not saved.'));
    return;
  }
  refreshCapabilities(host);
  void vscode.window.showInformationMessage(
    vscode.l10n.t('Database connection saved: {0}', label.trim()),
  );
}

async function removeProfile(host: FeatureHost): Promise<void> {
  const vault = databaseProfileVault(host.context);
  const profiles = vault.list();
  if (profiles.length === 0) {
    void vscode.window.showInformationMessage(vscode.l10n.t('No database connections are saved.'));
    return;
  }
  const picked = await vscode.window.showQuickPick(
    profiles.map((profile) => ({
      label: profile.label,
      description: `${profile.engine} · ${profile.environment}`,
      profile,
    })),
    {
      title: vscode.l10n.t('Remove database connection'),
      placeHolder: vscode.l10n.t('Connection to remove'),
    },
  );
  if (picked === undefined) return;
  await vault.remove(picked.profile.profileId);
  refreshCapabilities(host);
  void vscode.window.showInformationMessage(
    vscode.l10n.t('Database connection removed: {0}', picked.profile.label),
  );
}

/** The commands that add and remove the saved database connections the database tool needs. */
export const registerDatabaseProfiles: RegisterFeature = (host) => [
  vscode.commands.registerCommand(ADD_COMMAND, () => addProfile(host)),
  vscode.commands.registerCommand(REMOVE_COMMAND, () => removeProfile(host)),
];
