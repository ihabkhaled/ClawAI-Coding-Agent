import { REVIEW_DIMENSIONS } from '../code-review.constants';
import { COMMAND_EXPECTED_EFFECTS } from '../command-spec';
import { COMMAND_YIELD_AFTER_MS_MAX, COMMAND_YIELD_AFTER_MS_MIN } from '../command-yield.constants';
import {
  PULL_REQUEST_MERGE_METHODS,
  PULL_REQUEST_REVIEW_EVENTS,
} from '../pull-request-actions.constants';
import { CONVENTIONAL_TYPES } from '../pull-request.constants';

import { flagshipStagesInputSchema } from './flagship-stage-input-schema';
import { MAX_RUNTIME_JSON_ENTRIES } from './runtime-json-value';

import type { RuntimeJsonObject } from './runtime-tool-contracts';

const text = { type: 'string', maxLength: 1_048_576 } as const;
const integer = { type: 'integer', minimum: 0, maximum: 16_777_216 } as const;
const wideInteger = { type: 'integer', minimum: 0, maximum: 1_000_000_000 } as const;
/** GitHub's run and deployment ids passed one thousand million long ago. */
const githubId = { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER } as const;
const flag = { type: 'boolean' } as const;
const opaque = { type: 'object', properties: {}, additionalProperties: true } as const;
const texts = { type: 'array', items: text, maxItems: 10_000 } as const;
const integers = { type: 'array', items: integer, maxItems: 1_000 } as const;
const objects = { type: 'array', items: opaque, maxItems: 1_000 } as const;
const filesystemResultLimit = {
  type: 'integer',
  minimum: 1,
  maximum: MAX_RUNTIME_JSON_ENTRIES,
} as const;

function strict(
  properties: RuntimeJsonObject,
  required: readonly string[] = [],
): RuntimeJsonObject {
  return { type: 'object', properties, required, additionalProperties: false, maxProperties: 64 };
}

const identifier = { type: 'string', minLength: 2, maxLength: 200 } as const;
// Mirrors flagshipStrategySchema. A closed enum here would refuse the very
// strategy names the validator now accepts, and the model would never learn why.
//
// The slug rule is stated rather than expressed as `pattern`, which this
// catalog does not permit: a pattern is an unbounded regular expression, and
// every bound in these schemas exists so a tool definition cannot cost an
// unpredictable amount to check. The description is what the model reads, and
// the validator is what enforces it.
const flagshipStrategy = {
  type: 'string',
  minLength: 3,
  maxLength: 60,
  description:
    'Lowercase slug naming the approach, such as cross-stack-feature or security-hardening. Letters and digits with single hyphens between them.',
} as const;
const shortText = { type: 'string', minLength: 1, maxLength: 2_000 } as const;
const epochs = strict({ account: integer, workspace: integer, target: integer, policy: integer }, [
  'account',
  'workspace',
  'target',
  'policy',
]);
const modelPolicy = strict(
  {
    allowedProviders: texts,
    allowedModels: texts,
    localPreferred: flag,
    minimumContextTokens: integer,
  },
  ['allowedProviders', 'allowedModels', 'localPreferred', 'minimumContextTokens'],
);
const taskBudget = strict(
  { maxTokens: integer, maxToolCalls: integer, maxRuntimeMs: wideInteger, maxRetries: integer },
  ['maxTokens', 'maxToolCalls', 'maxRuntimeMs', 'maxRetries'],
);
const subAgentTask = strict(
  {
    taskId: identifier,
    role: {
      type: 'string',
      enum: [
        'explorer',
        'implementer',
        'tester',
        'reviewer',
        'security-reviewer',
        'documenter',
        'integrator',
      ],
    },
    definitionName: { type: 'string', minLength: 2, maxLength: 80 },
    goal: text,
    modelPolicy,
    contextNodeIds: texts,
    dependencies: texts,
    writeSet: texts,
    integrationSeams: texts,
    worktreeId: identifier,
    budget: taskBudget,
    tools: texts,
    riskCeiling: { type: 'string', enum: ['R0', 'R1', 'R2', 'R3'] },
    inherit: { type: 'string', enum: ['none', 'summary', 'findings'] },
    acceptanceChecks: texts,
    epochs,
  },
  [
    'taskId',
    'role',
    'goal',
    'modelPolicy',
    'contextNodeIds',
    'dependencies',
    'writeSet',
    'integrationSeams',
    'worktreeId',
    'budget',
    'tools',
    'riskCeiling',
    'acceptanceChecks',
    'epochs',
  ],
);
const subAgentGraph = strict(
  {
    graphId: identifier,
    parentRunId: identifier,
    tasks: { type: 'array', items: subAgentTask, minItems: 1, maxItems: 1_000 },
    maxConcurrency: integer,
  },
  ['graphId', 'parentRunId', 'tasks', 'maxConcurrency'],
);
const integrationCommit = strict(
  {
    taskId: identifier,
    worktreeId: identifier,
    commit: text,
    changedPaths: texts,
    integrationSeams: texts,
  },
  ['taskId', 'worktreeId', 'commit', 'changedPaths', 'integrationSeams'],
);
const integrationRequest = strict(
  {
    integrationId: identifier,
    targetWorktreeId: identifier,
    commits: { type: 'array', items: integrationCommit, minItems: 1, maxItems: 1_000 },
    mandatoryGateIds: texts,
  },
  ['integrationId', 'targetWorktreeId', 'commits', 'mandatoryGateIds'],
);
const flagshipBudget = strict(
  {
    maxRuntimeMs: wideInteger,
    maxStageAttempts: integer,
    maxModelTurns: integer,
    maxToolCalls: integer,
    maxSubAgents: integer,
  },
  ['maxRuntimeMs', 'maxStageAttempts', 'maxModelTurns', 'maxToolCalls', 'maxSubAgents'],
);
const flagshipRequest = strict(
  {
    deliveryId: identifier,
    runId: identifier,
    goal: text,
    strategy: flagshipStrategy,
    repositories: texts,
    writeSet: texts,
    acceptanceChecks: texts,
    stages: flagshipStagesInputSchema,
    // Integration refuses to run without one, so a model that cannot name a gate
    // can never finish a delivery.
    mandatoryGateIds: texts,
    budget: flagshipBudget,
  },
  ['deliveryId', 'runId', 'goal', 'strategy', 'repositories', 'budget'],
);
const elevationCommand = strict(
  {
    executable: text,
    arguments: texts,
    cwdRootKey: identifier,
    cwd: text,
    environment: opaque,
    timeoutMs: integer,
    outputLimitBytes: integer,
    expectedEffect: text,
    targetId: identifier,
    elevation: flag,
  },
  [
    'executable',
    'arguments',
    'cwdRootKey',
    'cwd',
    'environment',
    'timeoutMs',
    'outputLimitBytes',
    'expectedEffect',
    'targetId',
    'elevation',
  ],
);
const elevationRecipe = strict(
  {
    recipeId: text,
    command: elevationCommand,
    explanation: shortText,
    verification: elevationCommand,
  },
  ['recipeId', 'command', 'explanation', 'verification'],
);

export const runtimeToolInputSchemas = {
  advisor: strict({ question: text, context: text }, ['question']),
  board: strict({ kind: text, text: text, since: integer }, []),
  messages: strict({ to: text, text: text, since: integer }, []),
  scan: strict({ path: text }, ['path']),
  dependencyAudit: strict({ scanner: text }, []),
  workflows: strict(
    {
      name: text,
      description: text,
      graph: subAgentGraph,
      instruction: text,
      steps: texts,
      acceptanceChecks: texts,
      requestPrompt: text,
      overwrite: flag,
    },
    [],
  ),
  worktree: strict({ branch: text, startPoint: text, discard: flag }, []),
  schedule: strict(
    {
      prompt: text,
      label: text,
      kind: text,
      inMinutes: integer,
      everyMinutes: integer,
      cron: text,
      maxRuns: integer,
      id: text,
    },
    [],
  ),
  goal: strict({ statement: text, checks: texts, checkId: text, state: text, evidence: text }, []),
  remote: strict(
    {
      id: text,
      idempotencyKey: text,
      commandId: text,
      deviceId: text,
      name: text,
      command: text,
      intervalMinutes: integer,
      workingDir: text,
    },
    [],
  ),
  monitor: strict({ kind: text, path: text, pattern: text, timeoutMs: integer }, ['kind', 'path']),
  agents: strict({ graph: subAgentGraph }, ['graph']),
  ask: strict(
    {
      header: shortText,
      question: text,
      options: {
        type: 'array',
        items: strict({ label: shortText, description: shortText }, ['label']),
        minItems: 2,
        maxItems: 4,
      },
      allowOther: flag,
    },
    ['header', 'question', 'options'],
  ),
  browser: strict({
    sessionId: text,
    contextId: text,
    pageId: text,
    url: text,
    locator: opaque,
    targetLocator: opaque,
    value: text,
    point: opaque,
    delta: opaque,
    values: texts,
    relativePaths: texts,
    artifactPath: text,
    viewport: opaque,
    engine: text,
    device: opaque,
    timeoutMs: integer,
    fullPage: flag,
    attempts: integer,
    intervalMs: integer,
    requestTimeoutMs: integer,
    expectedStatuses: integers,
    processSessionId: text,
  }),
  command: strict(
    {
      executable: { type: 'string', minLength: 1, maxLength: 4_096 },
      arguments: {
        type: 'array',
        items: { type: 'string', maxLength: 32_768 },
        maxItems: 1_000,
      },
      cwdRootKey: { type: 'string', minLength: 1, maxLength: 100 },
      cwd: { type: 'string', minLength: 1, maxLength: 4_096 },
      environment: opaque,
      timeoutMs: { type: 'integer', minimum: 100, maximum: 7_200_000 },
      outputLimitBytes: { type: 'integer', minimum: 1_024, maximum: 16_777_216 },
      expectedEffect: { type: 'string', enum: [...COMMAND_EXPECTED_EFFECTS] },
      elevation: flag,
      background: flag,
      yieldAfterMs: {
        type: 'integer',
        minimum: COMMAND_YIELD_AFTER_MS_MIN,
        maximum: COMMAND_YIELD_AFTER_MS_MAX,
      },
      stdin: text,
      shell: opaque,
    },
    ['executable', 'cwdRootKey', 'timeoutMs', 'outputLimitBytes', 'expectedEffect'],
  ),
  container: strict({
    rootKey: text,
    engine: text,
    resource: text,
    tail: integer,
    contextPath: text,
    dockerfile: text,
    tag: text,
    image: text,
    name: text,
    arguments: texts,
    ports: objects,
    environment: opaque,
    receipt: opaque,
    executable: text,
    stdin: text,
    composeFile: text,
    projectName: text,
    services: texts,
    service: text,
  }),
  database: strict({
    rootKey: text,
    profileId: text,
    statement: text,
    rowLimit: integer,
    timeoutMs: integer,
    outputLimitBytes: integer,
    backupAcknowledged: flag,
  }),
  evidence: strict({ input: opaque, bundle: opaque, output: opaque }),
  elevation: strict({ recipe: elevationRecipe }, ['recipe']),
  flagship: strict({ request: flagshipRequest }, ['request']),
  files: strict({
    rootKey: text,
    path: text,
    startLine: integer,
    endLine: integer,
    maxBytes: integer,
    cursor: integer,
    limit: filesystemResultLimit,
    pattern: text,
    maxResults: filesystemResultLimit,
    query: text,
    regex: flag,
    ignoreCase: flag,
    contextLines: integer,
    multiline: flag,
    fileTypes: texts,
    transaction: opaque,
  }),
  end: strict({ reason: text, lifecycle: { type: 'string', enum: ['completed', 'abandoned'] } }, [
    'reason',
  ]),
  git: strict({
    rootKey: text,
    path: text,
    ref: text,
    baseBranch: text,
    branch: text,
    startPoint: text,
    newRootKey: text,
    worktreeRootKey: text,
    paths: texts,
    message: text,
    amend: flag,
    includeUntracked: flag,
    remote: text,
    refspec: text,
    forceWithLease: opaque,
    name: text,
    target: text,
  }),
  integration: strict({ request: integrationRequest }, ['request']),
  intelligence: strict({
    identity: opaque,
    query: text,
    nodeIds: texts,
    paths: texts,
    rootKey: text,
    path: text,
    line: integer,
    column: integer,
    minimumSeverity: text,
    maxResults: integer,
  }),
  journal: strict({
    journal: opaque,
    query: text,
    runId: text,
    lifecycle: {
      type: 'string',
      enum: [
        'resumable',
        'needs-revalidation',
        'blocked-by-drift',
        'completed',
        'cancelled',
        'abandoned',
      ],
    },
    label: shortText,
    pinned: flag,
    updatedSince: shortText,
  }),
  notify: strict({ message: shortText, kind: { type: 'string', enum: ['info', 'warning'] } }, [
    'message',
  ]),
  planning: strict({
    plan: opaque,
    output: opaque,
    document: text,
    revision: text,
    // set-tasks: without it the registry refused every task list the agent sent.
    tasks: objects,
  }),
  notebook: strict({
    rootKey: text,
    path: text,
    index: integer,
    source: text,
    cellType: text,
    kernelId: text,
    timeoutMs: integer,
  }),
  artifact: strict({ rootKey: text, path: text, title: text }, ['rootKey', 'path']),
  process: strict({
    executablePath: text,
    arguments: texts,
    cwdRootKey: text,
    cwd: text,
    environment: opaque,
    columns: integer,
    rows: integer,
    title: text,
    readinessPattern: text,
    expectedPorts: integers,
    receipt: opaque,
    receipts: objects,
    data: text,
  }),
  web: strict({
    query: text,
    maxResults: integer,
    providerId: text,
    url: text,
    timeoutMs: integer,
    refresh: flag,
    maxPages: integer,
    maxDepth: integer,
  }),
  mcp: strict({ server: shortText, tool: shortText, arguments: opaque, timeoutMs: integer }),
  quality: strict({ rootKey: text, scope: text, projects: objects, gateId: text }),
  services: strict({
    rootKey: text,
    definitions: objects,
    serviceIds: texts,
    serviceId: text,
  }),
  pullRequest: strict(
    {
      rootKey: text,
      baseBranch: text,
      title: text,
      summary: text,
      type: { type: 'string', enum: [...CONVENTIONAL_TYPES] },
      draft: flag,
      number: wideInteger,
      method: { type: 'string', enum: [...PULL_REQUEST_MERGE_METHODS] },
      event: { type: 'string', enum: [...PULL_REQUEST_REVIEW_EVENTS] },
      body: text,
      includeDiff: flag,
      id: githubId,
      branch: text,
      commit: text,
      state: { type: 'string', enum: ['open', 'closed', 'all'] },
      tag: text,
    },
    ['rootKey'],
  ),
  review: strict(
    {
      rootKey: text,
      baseBranch: text,
      dimensions: {
        type: 'array',
        items: { type: 'string', enum: [...REVIEW_DIMENSIONS] },
        minItems: 2,
        maxItems: 4,
      },
    },
    ['rootKey'],
  ),
} as const satisfies Readonly<Record<string, RuntimeJsonObject>>;
