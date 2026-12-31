import { effortFetch } from '../core/effort-header';
import { RUNTIME_ENGINE_ON_BY_DEFAULT } from '../core/runtime/runtime-chat-route.constants';

import { AGENT_SDK_DEFAULTS } from './agent-sdk.constants';
import { withinAgentFile } from './agent-team-file';
import { browserToolkit } from './browser-toolkit';
import { contractToolkit } from './contract-toolkit';
import { diagramToolkit } from './diagram-toolkit';
import { httpDocumentText } from './document-text-http';
import { httpFileCreation } from './file-creation-http';
import { fileCreationToolkit } from './file-creation-toolkit';
import { knowledgeToolkit } from './knowledge-toolkit';
import { mcpToolkit } from './mcp-toolkit';
import { httpMediaCreation } from './media-creation-http';
import { mediaCreationToolkit } from './media-creation-toolkit';
import {
  allowedAfterOutsideText,
  guardOutsideText,
  outsideTextMark,
  rememberingApprovals,
} from './outside-text';
import { permissionsForMode } from './permission-modes';
import { prToolkit } from './pr-toolkit';
import { processWatchToolkit } from './process-watch-toolkit';
import { sshReadToolkit } from './ssh-read-toolkit';
import { PLAN_TOOL_WITHHELD_PATTERN } from './task-plan-tool.constants';
import { combineToolkits, restrictToolkit } from './toolkit-compose';
import { resolveToolsProfile } from './tools-profile';
import { httpVision } from './vision-port-http';
import { visionToolkit } from './vision-tool';
import { httpWebResearch } from './web-research-http';
import { webToolkit } from './web-toolkit';
import { workspaceToolkit } from './workspace-toolkit';
import { AGENT_DEFAULT_TOOL_CATEGORIES } from './workspace-toolkit.constants';

import type { PdfTextPort } from '../backend/pdf-text-client';
import type { AgentToolkit } from './agent-sdk.types';
import type { AgentTeam } from './agent-team-tool.types';
import type { AgentConfig } from './create-agent.types';
import type { OutsideTextGuard } from './outside-text.types';
import type { AgentPermissions, WorkspaceMemory } from './workspace-toolkit.types';

/**
 * What a configured agent may do: the workspace tools, the MCP servers when
 * given, the web tools the research mode offers, the permission mode over the
 * local ones, and the allow and deny lists on top.
 *
 * Without `permissions`, the grant is read and git, plus `mcp` when servers
 * were configured — naming servers is the request to use them. Naming a
 * research mode is the same kind of request for the web tools, which are
 * reads and so are not asked about in any permission mode.
 *
 * `token` is read when a web call is made, because the run signs in after the
 * toolkit is built. With a `team` and the `agents` grant, `agent.team` is offered too.
 */
export function agentToolkit(
  config: AgentConfig,
  memory?: WorkspaceMemory,
  token: () => string | undefined = () => undefined,
  team?: AgentTeam,
): AgentToolkit {
  const remembered = rememberingApprovals(config.permissions);
  const permissions = effectivePermissions({ ...config, permissions: remembered.permissions });
  const guard = outsideTextGuard(config, remembered.asked);
  const workspace = workspaceToolkit(config.workspaceRoot, permissions, {
    ...memory,
    mayRunModelCheck: (call) => allowedAfterOutsideText(guard, call),
    secretEnvironment: config.secretEnvironment,
    toolLimits: config.toolLimits,
    documents: documentPort(config, memory, token),
  });
  const parts = [
    workspace,
    ...(offersProcessWatch(permissions)
      ? [processWatchToolkit(config.workspaceRoot, permissions, memory)]
      : []),
    ...(config.diagrams === true
      ? [diagramToolkit(config.workspaceRoot, permissions, memory)]
      : []),
    ...optionalParts(config, permissions, token, team),
  ];
  const combined = parts.length === 1 ? workspace : combineToolkits(parts);
  const profile =
    config.toolsProfile === undefined ? undefined : resolveToolsProfile(config.toolsProfile);
  const filtered = restrictToolkit(combined, {
    allow: config.allowedTools,
    deny: offersPlan(config, profile?.taskPlan === true)
      ? config.disallowedTools
      : [...(config.disallowedTools ?? []), PLAN_TOOL_WITHHELD_PATTERN],
  });
  // A profile narrows what the model is offered and may call; it grants nothing.
  const profiled =
    profile?.allow === undefined ? filtered : restrictToolkit(filtered, { allow: profile.allow });
  return guardOutsideText(withinAgentFile(profiled, config.teamLink?.tools), guard);
}

/** The person asked about a change once web text is in this agent's conversation. */
function outsideTextGuard(config: AgentConfig, asked: Set<string>): OutsideTextGuard {
  return {
    mark: config.outsideText ?? outsideTextMark(),
    approve: config.confirmOutsideText ?? config.permissions?.approve,
    asked,
  };
}

/** The toolkits that exist only when their option, grant or research mode asks for them. */
function optionalParts(
  config: AgentConfig,
  permissions: AgentPermissions,
  token: () => string | undefined,
  team: AgentTeam | undefined,
): readonly AgentToolkit[] {
  return [
    ...researchParts(config, permissions, token),
    ...deliveryParts(config, permissions, token, team),
  ].filter((part): part is AgentToolkit => part !== undefined);
}

/** Knowledge, tools from servers, the web, the browser and vision. */
function researchParts(
  config: AgentConfig,
  permissions: AgentPermissions,
  token: () => string | undefined,
): readonly (AgentToolkit | undefined)[] {
  const backendUrl = config.backendUrl ?? AGENT_SDK_DEFAULTS.backendUrl;
  return [
    config.loadKnowledge === true ? knowledgeToolkit(config.workspaceRoot, permissions) : undefined,
    config.mcp === undefined
      ? undefined
      : mcpToolkit(config.mcp, config.workspaceRoot, permissions),
    config.research === undefined
      ? undefined
      : webToolkit(config.research, config.webResearch ?? httpWebResearch(backendUrl, token)),
    permissions.allow.includes('browser')
      ? browserToolkit(config.browser ?? {}, permissions)
      : undefined,
    config.vision === undefined
      ? undefined
      : visionToolkit({
          workspace: config.workspaceRoot,
          permissions,
          model: config.vision.model,
          port:
            config.vision.port ??
            httpVision(
              backendUrl,
              token,
              effortFetch(() => config.modelEffort),
              {},
              {
                runtimeV2: config.vision.runtimeV2 ?? RUNTIME_ENGINE_ON_BY_DEFAULT,
              },
            ),
        }),
  ];
}

/** Pull requests, remote reads, checks, file and media creation, and the team. */
function deliveryParts(
  config: AgentConfig,
  permissions: AgentPermissions,
  token: () => string | undefined,
  team: AgentTeam | undefined,
): readonly (AgentToolkit | undefined)[] {
  const backendUrl = config.backendUrl ?? AGENT_SDK_DEFAULTS.backendUrl;
  return [
    config.pullRequests === true ? prToolkit(config.workspaceRoot, permissions) : undefined,
    config.sshRead === true
      ? sshReadToolkit([config.workspaceRoot, ...(config.teamLink?.roots ?? [])], permissions)
      : undefined,
    config.contractChecks === true ? contractToolkit(config.workspaceRoot, permissions) : undefined,
    config.createMedia === undefined
      ? undefined
      : mediaCreationToolkit({
          workspace: config.workspaceRoot,
          permissions,
          port:
            config.createMedia.port ??
            httpMediaCreation(
              backendUrl,
              token,
              effortFetch(() => config.modelEffort),
            ),
        }),
    config.fileCreation === true
      ? fileCreationToolkit({
          workspace: config.workspaceRoot,
          permissions,
          port: httpFileCreation(backendUrl, token),
        })
      : undefined,
    team?.toolkit(permissions.allow, permissions.approve),
  ];
}

function effectivePermissions(config: AgentConfig): AgentPermissions {
  const base = config.permissions ?? {
    allow:
      config.mcp === undefined
        ? AGENT_DEFAULT_TOOL_CATEGORIES
        : [...AGENT_DEFAULT_TOOL_CATEGORIES, 'mcp'],
  };
  return config.permissionMode === undefined
    ? base
    : permissionsForMode(config.permissionMode, base);
}

/** `process.watch` rides on the `command` grant; plan mode lists it so a refusal is answerable. */
function offersProcessWatch(permissions: AgentPermissions): boolean {
  return permissions.allow.includes('command') || permissions.offerRefused === true;
}

/** `task.plan` is offered when the run asked for a plan in any of the three ways. */
function offersPlan(config: AgentConfig, profileAsksForPlan: boolean): boolean {
  return (
    config.taskPlan === true ||
    config.requirePlan === true ||
    profileAsksForPlan ||
    (config.planSteps ?? []).length > 0
  );
}

/** The backend text extractor `workspace.file read` uses for PDF and Office files. */
function documentPort(
  config: AgentConfig,
  memory: WorkspaceMemory | undefined,
  token: () => string | undefined,
): PdfTextPort {
  return (
    memory?.documents ?? httpDocumentText(config.backendUrl ?? AGENT_SDK_DEFAULTS.backendUrl, token)
  );
}
