import { z } from 'zod';

import { neutralizeHiddenCharacters, neutralizeHtmlComments } from './external-text';

import type { SpecIssue, SpecIssueLimits, SpecIssueResult, SpecIssueRow } from './spec-issue.types';

const rowSchema = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  author: z.string(),
});
const issueSchema = rowSchema.extend({
  url: z.string(),
  body: z.string(),
  comments: z.array(z.object({ author: z.string(), body: z.string() })),
});
const listAnswerSchema = z.object({ ok: z.literal(true), issues: z.array(rowSchema) });
const viewAnswerSchema = z.object({ ok: z.literal(true), issue: issueSchema });
const refusalSchema = z.object({ ok: z.literal(false), detail: z.string() });

function visible(text: string): string {
  return neutralizeHiddenCharacters(neutralizeHtmlComments(text).text).text;
}

function refusal(answer: unknown): { readonly ok: false; readonly detail: string } {
  const parsed = refusalSchema.safeParse(answer);
  return { ok: false, detail: parsed.success ? visible(parsed.data.detail) : 'gh' };
}

export function specIssueRows(answer: unknown): SpecIssueResult<readonly SpecIssueRow[]> {
  const parsed = listAnswerSchema.safeParse(answer);
  if (!parsed.success) return refusal(answer);
  return {
    ok: true,
    value: parsed.data.issues.map((row) => ({
      number: row.number,
      title: visible(row.title),
      author: visible(row.author),
    })),
  };
}

/**
 * One issue as plain text. Hidden characters and HTML comments, which GitHub
 * does not show, are replaced by visible markers: the user must see every word
 * the model will read.
 */
export function specIssue(answer: unknown, limits: SpecIssueLimits): SpecIssueResult<SpecIssue> {
  const parsed = viewAnswerSchema.safeParse(answer);
  if (!parsed.success) return refusal(answer);
  const { author, body, comments, number, title, url } = parsed.data.issue;
  const text = [
    `Issue #${String(number)}: ${title}`,
    `Author: ${author}`,
    `Link: ${url}`,
    '',
    body.trim() === '' ? '(no description)' : body,
    ...comments.flatMap((comment) => ['', `Comment by ${comment.author}:`, comment.body]),
  ].join('\n');
  return {
    ok: true,
    value: {
      number,
      title: visible(title),
      author: visible(author),
      text: visible(text),
      cut:
        body.length >= limits.body ||
        comments.length >= limits.comments ||
        comments.some((comment) => comment.body.length >= limits.comment),
    },
  };
}
