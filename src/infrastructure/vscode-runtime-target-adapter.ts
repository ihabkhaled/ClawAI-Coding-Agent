import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

import { DESKTOP_SCREEN_RELEASED, DESKTOP_TARGET_ID } from '../core/desktop-screen.constants';
import {
  buildCapabilityManifest,
  type CapabilityManifest,
  type ExecutionTarget,
} from '../core/runtime/capability-manifest';
import { advertisedWorkspaceRootKey } from '../core/workspace-scope';

import { agentMailboxToolDefinition } from './agent-mailbox-tool-executor';
import { askUserToolDefinition } from './ask-user-tool-executor';
import { browserToolDefinition } from './browser-tool-executor';
import { containerToolDefinition } from './container-tool-executor';
import { contractToolDefinition } from './contract-tool-executor';
import { DATABASE_CLIENT_PROGRAMS } from './database-clients.constants';
import { databaseToolDefinition } from './database-tool-executor';
import { desktopToolDefinition } from './desktop-tool-executor';
import { developmentServiceToolDefinition } from './development-service-tool-executor';
import { diagramToolDefinition } from './diagram-tool-executor';
import { editorToolDefinition } from './editor-tool-executor';
import { elevationToolDefinition } from './elevation-tool-executor';
import { endConversationToolDefinition } from './end-conversation-tool-executor';
import { evidenceToolDefinition } from './evidence-tool-executor';
import { fileCreationToolDefinition } from './file-creation-tool-executor';
import { flagshipToolDefinition } from './flagship-tool-executor';
import { gitToolDefinition } from './git-tool-executor';
import { httpRequestToolDefinition } from './http-request-tool-executor';
import { integrationToolDefinition } from './integration-tool-executor';
import { intelligenceToolDefinition } from './intelligence-tool-executor';
import { knowledgeToolDefinition } from './knowledge-tool-executor';
import { mediaCreationToolDefinition } from './media-creation-tool-executor';
import { notifyUserToolDefinition } from './notify-user-tool-executor';
import { planningToolDefinition } from './planning-tool-executor';
import { processSupervisorToolDefinition } from './process-supervisor-tool-executor';
import { qualityToolDefinition } from './quality-tool-executor';
import { runJournalToolDefinition } from './run-journal-tool-executor';
import { shellScriptToolDefinition } from './shell-script-tool-executor';
import { sshReadToolDefinition } from './ssh-read-tool-executor';
import { structuredCommandToolDefinition } from './structured-command-tool-executor';
import { subAgentToolDefinition } from './sub-agent-tool-executor';
import { toolSearchToolDefinition } from './tool-search-tool-executor';
import { workspaceFilesystemToolDefinition } from './vscode-filesystem-tool-executor';
import { webResearchToolDefinition } from './web-research-tool-executor';

import type { ToolDefinition } from '../core/runtime/runtime-tool-contracts';
import type {
  ExtensionHostDescriptor,
  RuntimeArchitecture,
  RuntimeHostKind,
  RuntimeHostProbe,
  RuntimeManifestIdentity,
  RuntimeOsFamily,
} from './vscode-runtime-target.types';

const knownShells = ['powershell', 'pwsh', 'cmd', 'bash', 'sh', 'zsh', 'fish', 'nushell'] as const;

export function detectRuntimePrerequisites(
  extensionRoot: string,
): RuntimeHostProbe['prerequisites'] {
  const executable = (names: readonly string[]): boolean =>
    names.some((name) => {
      if (path.isAbsolute(name)) return existsSync(name);
      const extensions = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
      return (process.env.PATH ?? process.env.Path ?? '')
        .split(path.delimiter)
        .some((directory) =>
          extensions.some((suffix) => existsSync(path.join(directory, `${name}${suffix}`))),
        );
    });
  const helper = path.join(extensionRoot, 'resources', 'elevation-helper.mjs');
  const helperDigest = `${helper}.sha256`;
  let elevation = false;
  if (existsSync(helper) && existsSync(helperDigest)) {
    const actual = createHash('sha256').update(readFileSync(helper)).digest('hex');
    const expected = readFileSync(helperDigest, 'utf8').trim().split(/\s+/u)[0];
    elevation = actual === expected && executable(['node', process.execPath]);
  }
  return {
    browser: hasInstalledPlaywrightBrowser(extensionRoot),
    container: executable(['docker', 'podman']),
    database: executable(DATABASE_CLIENT_PROGRAMS),
    elevation,
    git: executable(['git']),
    process: process.platform === 'win32' || executable(['sh', 'bash', 'zsh']),
  };
}

function hasInstalledPlaywrightBrowser(extensionRoot: string): boolean {
  const registry = path.join(extensionRoot, 'browsers.json');
  if (!existsSync(registry)) return false;
  let revision: string | undefined;
  try {
    const parsed = JSON.parse(readFileSync(registry, 'utf8')) as {
      readonly browsers?: readonly { readonly name?: string; readonly revision?: string }[];
    };
    revision = parsed.browsers?.find(({ name }) => name === 'chromium')?.revision;
  } catch {
    return false;
  }
  if (revision === undefined) return false;
  const cacheRoot = playwrightCacheRoot(extensionRoot);
  const executable = playwrightExecutableParts();
  return existsSync(path.join(cacheRoot, `chromium-${revision}`, ...executable));
}

function playwrightCacheRoot(extensionRoot: string): string {
  const configured = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (configured === '0') {
    return path.join(extensionRoot, 'node_modules', 'playwright-core', '.local-browsers');
  }
  if (configured !== undefined && path.isAbsolute(configured)) return configured;
  if (process.platform === 'win32') {
    return path.join(process.env.LOCALAPPDATA ?? homedir(), 'ms-playwright');
  }
  if (process.platform === 'darwin') {
    return path.join(homedir(), 'Library', 'Caches', 'ms-playwright');
  }
  return path.join(homedir(), '.cache', 'ms-playwright');
}

function playwrightExecutableParts(): readonly string[] {
  if (process.platform === 'win32') return ['chrome-win64', 'chrome.exe'];
  if (process.platform === 'darwin') {
    return ['chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'];
  }
  return ['chrome-linux', 'chrome'];
}

function hostKindFor(probe: RuntimeHostProbe): RuntimeHostKind {
  if (probe.remoteName === 'wsl') return 'remote-wsl';
  if (probe.remoteName === 'ssh-remote') return 'remote-ssh';
  if (probe.remoteName === 'dev-container') return 'dev-container';
  if (probe.remoteName === 'codespaces') return 'codespaces';
  if (probe.remoteName !== undefined && probe.remoteName.length > 0) return 'unknown';
  return probe.uiKind === 'web' ? 'web-limited' : 'desktop-local';
}

function osFamilyFor(platform: string): RuntimeOsFamily {
  if (platform === 'win32') return 'windows';
  if (platform === 'darwin') return 'macos';
  if (platform === 'linux') return 'linux';
  return 'unknown';
}

function architectureFor(architecture: string): RuntimeArchitecture {
  if (architecture === 'x64' || architecture === 'arm64' || architecture === 'arm') {
    return architecture;
  }
  return 'unknown';
}

function shellFor(shell: string | undefined): (typeof knownShells)[number] | undefined {
  const executable = shell
    ?.split(/[\\/]/u)
    .at(-1)
    ?.replace(/\.exe$/iu, '')
    .toLowerCase();
  return knownShells.find((candidate) => candidate === executable);
}

function targetKindFor(hostKind: RuntimeHostKind): ExecutionTarget['kind'] {
  const targetKinds: Partial<Record<RuntimeHostKind, ExecutionTarget['kind']>> = {
    'desktop-local': 'local',
    'remote-wsl': 'wsl',
    'remote-ssh': 'remote-ssh',
    'dev-container': 'dev-container',
    codespaces: 'codespace',
  };
  return targetKinds[hostKind] ?? 'unknown';
}

export function describeExtensionHost(probe: RuntimeHostProbe): ExtensionHostDescriptor {
  return {
    architecture: architectureFor(probe.architecture),
    extensionKind: probe.extensionKind,
    hostKind: hostKindFor(probe),
    osFamily: osFamilyFor(probe.platform),
    remoteName: probe.remoteName,
    uiKind: probe.uiKind,
  };
}

export function describeRuntimeTarget(probe: RuntimeHostProbe): ExecutionTarget {
  const host = describeExtensionHost(probe);
  const shell = shellFor(probe.shell);
  const writable =
    probe.workspaceTrusted &&
    probe.workspaceFolders.length > 0 &&
    probe.workspaceFolders.every((folder) => folder.scheme === 'file');
  // `online` is the target's execution readiness, never its internet reachability. A trusted
  // local workspace stays dispatchable while the host is offline; network reachability is a
  // separate registered fact. A rootless window has nothing to execute against.
  const executionReady = probe.workspaceFolders.length > 0;

  return {
    id: 'target:workspace',
    kind: targetKindFor(host.hostKind),
    label: 'Current VS Code workspace',
    hostKind: host.hostKind,
    osFamily: host.osFamily,
    architecture: host.architecture,
    shells: shell === undefined ? [] : [shell],
    defaultShell: shell,
    workspaceRoots: probe.workspaceFolders.map((folder, index) => ({
      rootKey: advertisedWorkspaceRootKey(index),
      uri: folder.uri,
      access: writable ? 'read-write' : 'read',
    })),
    online: executionReady,
    capabilities: writable ? ['legacy.chat', 'legacy.edit-plan'] : ['legacy.chat'],
  };
}

/** The manifest lists what a tool can do, not its prose or argument schema. */
function manifestTool(
  definition: Pick<ToolDefinition, 'name' | 'version' | 'operations' | 'riskClasses' | 'targetIds'>,
): CapabilityManifest['tools'][number] {
  return {
    name: definition.name,
    version: definition.version,
    operations: definition.operations,
    riskClasses: definition.riskClasses,
    targetIds: definition.targetIds,
  };
}

/** The build switch is a parameter so it reads as a flag, not as the constant it is today. */
function offersDesktop(probe: RuntimeHostProbe, released: boolean = DESKTOP_SCREEN_RELEASED) {
  return released && probe.prerequisites.container;
}

export function buildRuntimeCapabilityManifest(
  probe: RuntimeHostProbe,
  identity: RuntimeManifestIdentity,
): CapabilityManifest {
  const target = describeRuntimeTarget(probe);
  const tools: CapabilityManifest['tools'] = [
    {
      name: 'legacy.chat',
      version: '1.0',
      operations: ['request'],
      riskClasses: ['network'],
      targetIds: [target.id],
    },
  ];
  if (target.capabilities.includes('legacy.edit-plan')) {
    tools.push({
      name: 'legacy.edit-plan',
      version: '1.0',
      operations: ['propose', 'apply-approved'],
      riskClasses: ['workspace-write'],
      targetIds: [target.id],
    });
  }

  const targets: ExecutionTarget[] = [target];
  if (probe.workspaceTrusted && target.workspaceRoots.length > 0) {
    const localDefinitions = localToolDefinitions(probe);
    target.capabilities.push(...localDefinitions.map(({ name }) => name));
    tools.push(...localDefinitions.map(manifestTool));
    const specializedTargets = [
      ...(probe.prerequisites.container
        ? [
            {
              id: 'target:container',
              label: 'Workspace container engine',
              definition: containerToolDefinition,
            },
          ]
        : []),
      ...(probe.prerequisites.database && probe.databaseProfilesConfigured === true
        ? [
            {
              id: 'target:database',
              label: 'Approved database profiles',
              definition: databaseToolDefinition,
            },
          ]
        : []),
      // A target of its own: a tool with none is filtered out of every run (case 55).
      ...(offersDesktop(probe)
        ? [
            {
              id: DESKTOP_TARGET_ID,
              label: 'Isolated desktop container',
              definition: desktopToolDefinition,
            },
          ]
        : []),
      ...(probe.prerequisites.browser
        ? [
            {
              id: 'target:browser',
              label: 'Isolated Playwright browser',
              definition: browserToolDefinition,
            },
          ]
        : []),
    ] as const;
    for (const specialized of specializedTargets) {
      targets.push({
        ...target,
        id: specialized.id,
        label: specialized.label,
        capabilities: [specialized.definition.name],
      });
      tools.push(manifestTool(specialized.definition));
    }
  }

  return buildCapabilityManifest({
    protocolVersion: '2.0',
    manifestId: identity.manifestId,
    generatedAt: identity.generatedAt,
    extension: {
      name: 'clawai-coding-agent',
      version: probe.extensionVersion,
      vscodeVersion: probe.vscodeVersion,
      hostKind: target.hostKind,
    },
    targets,
    tools,
    policy: {
      mode: 'manual',
      workspaceTrusted: probe.workspaceTrusted,
      immutableDenials: ['secret-read', 'hidden-reasoning', 'unscoped-effects'],
      approvalClasses: ['workspace-write'],
      networkPolicy: 'allowlisted',
      secretHandling: 'host-mediated-never-model-readable',
    },
  });
}

/** Contract checks need their switch and a host; SSH needs an enabled inventory. */
function waveOptInDefinitions(probe: RuntimeHostProbe) {
  const hosts = probe.optInTools?.httpAllowHosts.length ?? 0;
  return [
    ...(probe.optInTools?.contractChecksEnabled === true && hosts > 0
      ? [contractToolDefinition]
      : []),
    ...(probe.optInTools?.mediaCreationEnabled === true ? [mediaCreationToolDefinition] : []),
    ...(probe.sshReadEnabled === true && probe.prerequisites.process
      ? [sshReadToolDefinition]
      : []),
    ...(probe.fileCreationEnabled === true ? [fileCreationToolDefinition] : []),
    ...(probe.editorToolEnabled === true ? [editorToolDefinition] : []),
  ];
}

function localToolDefinitions(probe: RuntimeHostProbe) {
  const definitions = [
    workspaceFilesystemToolDefinition,
    // Asking the user needs no host prerequisite and no workspace trust: it
    // reads nothing and writes nothing. It has to be advertised unconditionally
    // or `executableToolDefinitions` filters it out of the offered catalog and
    // the model is never told the question channel exists.
    askUserToolDefinition,
    // Notifying carries the same reasoning as asking: no host prerequisite, no
    // trust, nothing read or written. Advertised unconditionally or the model
    // is never told it can reach a user who walked away.
    notifyUserToolDefinition,
    // Declaring a run finished needs no host prerequisite either, and a run
    // that cannot say how it ended leaves no terminal record at all.
    endConversationToolDefinition,
    // F028: loading a deferred schema needs no prerequisite or trust; the
    // transport drops it again when nothing in the catalog is deferred.
    toolSearchToolDefinition,
    intelligenceToolDefinition,
    // Read-only search over the repo's own rules; needs no prerequisite.
    knowledgeToolDefinition,
    planningToolDefinition,
    diagramToolDefinition,
    runJournalToolDefinition,
    evidenceToolDefinition,
    // Reads the web through the research service, under the approvals in force.
    // Each run narrows or drops it by the composer's Web research choice.
    webResearchToolDefinition,
  ];
  if (probe.prerequisites.process) {
    definitions.push(
      structuredCommandToolDefinition,
      processSupervisorToolDefinition,
      qualityToolDefinition,
      developmentServiceToolDefinition,
    );
  }
  if (probe.prerequisites.git) definitions.push(gitToolDefinition, integrationToolDefinition);
  if (probe.prerequisites.git && probe.prerequisites.process) {
    // Messaging only means something once there are agents to address, so it
    // is offered with the tool that creates them.
    definitions.push(subAgentToolDefinition, agentMailboxToolDefinition, flagshipToolDefinition);
  }
  if (probe.prerequisites.elevation) definitions.push(elevationToolDefinition);
  // Opt-in tools exist for the model only when the user switched them on. Setting off means
  // not advertised, so the model is never told a tool it cannot use.
  if ((probe.optInTools?.httpAllowHosts.length ?? 0) > 0)
    definitions.push(httpRequestToolDefinition);
  if (probe.optInTools?.shellEnabled === true && probe.prerequisites.process) {
    definitions.push(shellScriptToolDefinition);
  }
  definitions.push(...waveOptInDefinitions(probe));
  return definitions;
}
