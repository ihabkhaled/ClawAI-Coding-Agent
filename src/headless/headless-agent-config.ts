import { approvalFrom } from './headless-approval';
import { withMcpCredentials } from './mcp/mcp-credential-variable';
import { withMcpTokens } from './mcp/mcp-login-service';

import type { RuntimeTransportPort } from '../sdk/agent-sdk.types';
import type { AgentCommandSandbox } from '../sdk/command-confinement.types';
import type { AgentAuth, AgentConfig } from '../sdk/create-agent.types';
import type { HeadlessEnvironment, HeadlessInvocation, HeadlessIo } from './headless-args.types';
import type { HeadlessInputs } from './headless-inputs.types';

/** The tools that are off until their own flag names them. */
function optInTools(invocation: HeadlessInvocation): Partial<AgentConfig> {
  return {
    ...(invocation.pullRequests === true ? { pullRequests: true } : {}),
    ...(invocation.diagrams === true ? { diagrams: true } : {}),
    ...(invocation.sshRead === true ? { sshRead: true } : {}),
    ...(invocation.contractChecks === true ? { contractChecks: true } : {}),
    ...(invocation.createMedia === true ? { createMedia: {} } : {}),
    ...(invocation.fileCreation === true ? { fileCreation: true } : {}),
  };
}

/** What the flags decided about the extras: images, vision, browser and the tool profile. */
function extraTools(invocation: HeadlessInvocation): Partial<AgentConfig> {
  return {
    browser:
      invocation.browserAllowHosts === undefined
        ? undefined
        : { allowHosts: invocation.browserAllowHosts },
    loadKnowledge: invocation.loadKnowledge,
    ...optInTools(invocation),
    ...(invocation.images === undefined ? {} : { images: invocation.images }),
    ...(invocation.vision === true ? { vision: { model: invocation.visionModel } } : {}),
    maxAgents: invocation.maxAgents,
    ...(invocation.toolLimits === undefined ? {} : { toolLimits: invocation.toolLimits }),
    toolsProfile: invocation.toolsProfile,
    deferTools: invocation.deferTools,
  };
}

/** The grants of one invocation; a permission mode is what brings the approval question. */
function permissionsOf(
  invocation: HeadlessInvocation,
  sandbox: AgentCommandSandbox | undefined,
  approve: ReturnType<typeof approvalFrom>,
): NonNullable<AgentConfig['permissions']> {
  return {
    allow: invocation.allowTools,
    allowedExecutables: invocation.allowCommands,
    ...(invocation.allowShell === true ? { shell: { deny: invocation.shellDeny } } : {}),
    ...(sandbox === undefined ? {} : { sandbox }),
    writeScope: invocation.writeScope,
    writeDeny: invocation.writeDeny,
    privateExclude: invocation.privateExclude,
    httpAllowHosts: invocation.httpAllowHosts,
    ...(invocation.permissionMode === undefined ? {} : { approve }),
  };
}

/** The model and where it is reached. */
function connectionOf(invocation: HeadlessInvocation): Partial<AgentConfig> {
  return {
    backendUrl: invocation.backendUrl,
    model: invocation.model,
    provider: invocation.provider,
    ...(invocation.fallbackModels === undefined
      ? {}
      : { fallbackModels: invocation.fallbackModels }),
  };
}

/** What one invocation asks of the SDK: identity, grants, files already read, MCP tokens. */
export function agentConfigFor(input: {
  readonly invocation: HeadlessInvocation;
  readonly inputs: Omit<Extract<HeadlessInputs, { ok: true }>, 'prompt'>;
  readonly auth: AgentAuth;
  readonly threadId: string | undefined;
  readonly environment: HeadlessEnvironment;
  readonly io: HeadlessIo;
  readonly transport: RuntimeTransportPort | undefined;
  /** A person is at the keyboard, so the run shows them online. */
  readonly interactive?: boolean | undefined;
  /** The sandbox `--sandbox` asked for, already running. */
  readonly sandbox?: AgentCommandSandbox | undefined;
}): AgentConfig {
  const { invocation, inputs } = input;
  const approve = approvalFrom(input.io);
  return {
    auth: input.auth,
    workspaceRoot: invocation.workspace,
    ...connectionOf(invocation),
    permissions: permissionsOf(invocation, input.sandbox, approve),
    // Asked in every mode once web text is in the conversation; with no terminal it refuses.
    confirmOutsideText: approve,
    permissionMode: invocation.permissionMode,
    allowedTools: invocation.allowedTools,
    disallowedTools: invocation.disallowedTools,
    effort: invocation.effort,
    modelEffort: invocation.modelEffort,
    speed: invocation.speed,
    context: invocation.context,
    research: invocation.research,
    ...extraTools(invocation),
    threadId: input.threadId,
    useMemory: invocation.useMemory,
    systemPrompt: inputs.systemPrompt,
    doneChecks: inputs.doneChecks,
    planSteps: inputs.planSteps,
    requirePlan: invocation.requirePlan,
    taskPlan: invocation.taskPlan,
    mcp:
      inputs.mcp === undefined
        ? undefined
        : withMcpCredentials(
            withMcpTokens(inputs.mcp, invocation, input.environment),
            input.environment,
            invocation.workspace,
          ),
    transport: input.transport,
    ...(input.interactive === true ? { reportPresence: true } : {}),
  };
}
