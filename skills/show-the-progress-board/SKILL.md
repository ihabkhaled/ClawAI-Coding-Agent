---
name: show-the-progress-board
description: Open every new chat or window, and answer "progress?", with one board of the whole job, its phases, tasks and sub-tasks, each with a bar. Use when several tasks or agents are running, or the owner asks where things stand.
---

# Show the progress board

Rule: `docs/RULES.md` 31.

## When to use

In the first reply of every new chat or window, unasked. When the owner asks for progress, or more than one task or
agent is running.

## When NOT to use

A single small change later in a chat; one line is enough. The first reply of a chat always carries the board.

## Where the board comes from

Inside the ClawAI monorepo checkout there is one board file for all windows, `board.json` in the progress folder of the
monorepo lab directory; draw it there with `npm run progress:board -- <that file>` and never by hand (monorepo rule 79). A checkout of this repository alone has no drawing tool: write the same rows, with the steps below.

## Procedure

1. List every task and sub-task under its phase: write, combine, full test, documents, go live.
2. Give each one a step from evidence, never from a feeling: waiting 0%, started 10%, writing 30%, testing 50%, checking 70%, finished 100%.
   A parent is the average of its children.
3. Show the whole job first, then the phases, then only the unfinished tasks:

   ```text
   WHOLE JOB            ██████░░░░  60%
     Write the code     ██████████ 100%  finished
     Full test          █████░░░░░  50%  testing
     Go live            ░░░░░░░░░░   0%  waiting
   ```

4. While agents work, check every 30 seconds and post the board when something changed.
5. Under it, at most five short lines: what is blocked, and what only the owner can do.

## Pitfalls

- Showing "written" as "released". A task is finished only when its proof exists.
- A percentage that promises time. The bar is the step reached, not the time left; say so.

## Definition of done

Every running task is on the board, and each step has evidence behind it.
