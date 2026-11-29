import { z } from 'zod';

import { ACTIONS_TEXT_CHARS } from './pr-runs.constants';

/** Text from GitHub, cut to size; GitHub sends `null` or nothing for what is not known yet. */
const text = z
  .string()
  .nullish()
  .transform((value) => (value ?? '').slice(0, ACTIONS_TEXT_CHARS));

/** One run as the model is shown it: only these fields leave the answer of `gh`. */
export const actionsRunSchema = z
  .object({
    databaseId: z.number(),
    workflowName: text,
    displayTitle: text,
    status: text,
    conclusion: text,
    headBranch: text,
    headSha: text,
    event: text,
    createdAt: text,
  })
  .transform((run) => ({
    id: run.databaseId,
    workflow: run.workflowName,
    title: run.displayTitle,
    status: run.status,
    conclusion: run.conclusion,
    branch: run.headBranch,
    commit: run.headSha,
    event: run.event,
    createdAt: run.createdAt,
  }));

/** One job, keeping of its steps only the names of those that failed. */
export function actionsJobSchema(failedStepLimit: number) {
  return z
    .object({
      name: text,
      status: text,
      conclusion: text,
      steps: z.array(z.object({ name: text, conclusion: text })).nullish(),
    })
    .transform((job) => ({
      name: job.name,
      status: job.status,
      conclusion: job.conclusion,
      failedSteps: (job.steps ?? [])
        .filter((step) => step.conclusion === 'failure')
        .slice(0, failedStepLimit)
        .map((step) => step.name),
    }));
}
