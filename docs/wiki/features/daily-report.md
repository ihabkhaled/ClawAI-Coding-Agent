# What did I do today

> `/today`, or the command "Show What I Did on a Day", opens a local page of your own commits and your
> conversations with the agent in this folder for a day. An AI summary is written only if you ask for it.

## Why

- **Business:** stand-ups and end-of-day notes are a common reason to open a tool like this; Kiro and Antigravity
  advertise the same idea. It costs nothing unless the user asks for the summary.
- **Product:** you can say what you did without remembering it, and see which agent runs finished, stopped or
  were left open.
- **Technical:** the page is built from data the extension already holds (`git log` and the run journals), by pure
  code in `src/core/daily-report.ts`; only the optional summary uses a model.

## Before and after

- Before: the report code existed but nothing opened it.
- After: pick Today, Yesterday or a typed day (`YYYY-MM-DD`, not in the future). The page lists your commits (time,
  short hash, subject) and your conversations (title, finished, stopped, not finished), and a link "Write a
  summary with AI".

## How it works

- Commits: `git log` for the configured git user on any local branch, merges left out, at most 200, read through
  the same bounded command runner as the other git reads. The address is compared again after git answers.
- Conversations: only this account's runs in this folder that started or ended on the day, grouped by
  conversation, at most 100. With zero data retention on, only this editor session is known and the page says so.
- The summary is one bounded model question. It carries only the commit subjects and conversation titles that are
  on the page, as data. It uses the user's allowance, says so beside the link, and runs once per page.

## How it fails

- Not a git repository, no commit yet, or no email set in git: the page says the commits could not be read, which
  is different from "no commits".
- A failed summary shows its reason and the link comes back.
- Closing the page cancels a summary in progress. If the signed-in account changes, the page is closed and no
  summary is written for the next account.
- An untrusted workspace opens nothing.

## Security

- The page runs no script and loads nothing (`default-src 'none'`). Commit subjects come from a repository, so
  they are escaped, secrets in them are redacted, and the only command link the page may use is the summary.
- Nothing leaves the machine before the user follows the summary link. No new setting, tool or network reach.
- Only your own commits and your own account's runs are shown.

## Not verified

- Not opened in a real editor; the page is covered by unit tests of its HTML and of the feature with a fake editor.
- The summary text quality was not checked against real models.
- Tests: `daily-report`, `daily-report-html`, `git-own-commits`, `daily-report-feature`.
