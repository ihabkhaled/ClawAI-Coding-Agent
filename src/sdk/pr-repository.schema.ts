import { z } from 'zod';

import { redactText } from '../core/redaction';

import {
  REPOSITORY_ASSET_LIMIT,
  REPOSITORY_BODY_CHARS,
  REPOSITORY_COMMENT_CHARS,
  REPOSITORY_COMMENT_LIMIT,
  REPOSITORY_LABEL_LIMIT,
  REPOSITORY_TEXT_CHARS,
} from './pr-repository.constants';

/** Redacted before it is cut, so a cut cannot leave half a secret that no longer looks like one. */
const text = (limit = REPOSITORY_TEXT_CHARS) =>
  z
    .string()
    .nullish()
    .transform((value) => redactText(value ?? '').slice(0, limit));

const person = z
  .object({ login: text() })
  .nullish()
  .transform((value) => value?.login ?? 'unknown');

const flag = z
  .boolean()
  .nullish()
  .transform((value) => value === true);

const issueFields = {
  number: z.number().int(),
  title: text(),
  state: text(),
  author: person,
  labels: z
    .array(z.object({ name: text() }))
    .nullish()
    .transform((labels) =>
      (labels ?? []).slice(0, REPOSITORY_LABEL_LIMIT).map((label) => label.name),
    ),
  createdAt: text(),
  updatedAt: text(),
  url: text(),
};

export const issueSchema = z.object(issueFields);

/** One issue with the latest comments. */
export const issueViewSchema = z.object({
  ...issueFields,
  body: text(REPOSITORY_BODY_CHARS),
  comments: z
    .array(z.object({ author: person, body: text(REPOSITORY_COMMENT_CHARS) }))
    .nullish()
    .transform((comments) => (comments ?? []).slice(-REPOSITORY_COMMENT_LIMIT)),
});

export const releaseSchema = z
  .object({
    tagName: text(),
    name: text(),
    isDraft: flag,
    isPrerelease: flag,
    isLatest: flag,
    publishedAt: text(),
  })
  .transform((release) => ({
    tag: release.tagName,
    name: release.name,
    draft: release.isDraft,
    prerelease: release.isPrerelease,
    latest: release.isLatest,
    publishedAt: release.publishedAt,
  }));

export const releaseViewSchema = z
  .object({
    tagName: text(),
    name: text(),
    isDraft: flag,
    isPrerelease: flag,
    publishedAt: text(),
    author: person,
    url: text(),
    body: text(REPOSITORY_BODY_CHARS),
    assets: z.array(z.object({ name: text(), size: z.number().nullish() })).nullish(),
  })
  .transform((release) => ({
    tag: release.tagName,
    name: release.name,
    draft: release.isDraft,
    prerelease: release.isPrerelease,
    publishedAt: release.publishedAt,
    author: release.author,
    url: release.url,
    body: release.body,
    assets: (release.assets ?? [])
      .slice(0, REPOSITORY_ASSET_LIMIT)
      .map((asset) => ({ name: asset.name, bytes: asset.size ?? 0 })),
  }));

/** A deployment's `payload` can hold anything, so it is never passed on. */
export const deploymentSchema = z
  .object({
    id: z.number(),
    sha: text(),
    ref: text(),
    environment: text(),
    description: text(),
    created_at: text(),
    creator: person,
  })
  .transform((deployment) => ({
    id: deployment.id,
    commit: deployment.sha,
    ref: deployment.ref,
    environment: deployment.environment,
    description: deployment.description,
    createdAt: deployment.created_at,
    creator: deployment.creator,
  }));

export const deploymentStatusSchema = z
  .object({ state: text(), description: text(), created_at: text(), environment_url: text() })
  .transform((status) => ({
    state: status.state,
    description: status.description,
    createdAt: status.created_at,
    url: status.environment_url,
  }));
