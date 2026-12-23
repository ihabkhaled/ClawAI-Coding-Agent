# Sessions and history

Every conversation is saved to your ClawAI account, so you can come back to it
later, from another window, or from another machine.

**Needs:** your ClawAI backend, which stores conversations. If you are signed out,
history is not shown.

## Finding a conversation

- The **History** view in the ClawAI sidebar lists your recent conversations. The
  `clawAI.historyLimit` setting controls how many are shown (50 by default, from 5 to 500).
- The chat panel also has a **Recent conversations** menu (under **More actions**).
- The **New conversation** button (a plus sign) in the chat panel opens a fresh
  conversation. New chats are titled **New ClawAI chat** until they are named.
  You can keep several chat tabs open.
- Closed a chat by accident? Press `Ctrl+Alt+T` (**ClawAI: Reopen Closed Chat**).
- To search what the agent did, press `Ctrl+Alt+H` (**ClawAI: Search Run History**).
  Type part of the goal, and optionally narrow by outcome: completed, abandoned,
  cancelled, resumable or blocked by drift. Results open as a safe, redacted
  summary.
- To find text inside one conversation, use the **Find** row above the message box
  (`Ctrl+F` inside the panel). See [Chat navigation](../wiki/features/chat-navigation.md).

## Rename, pin, group, archive

- **ClawAI: Rename Conversation**: a name you will recognize next week beats the
  automatic title.
- **ClawAI: Pin or Unpin a Conversation**: keep an important one at the top. Pins are
  kept on your ClawAI account, so they follow you to every computer.
- **ClawAI: Group Conversation**: file a conversation into a named group, create a
  new group, or take it out of one. Groups are kept on this computer, in this
  project's saved editor state. They are not stored on the server, so they do not
  follow you to another machine.
- **ClawAI: Archive Conversation**: hides a conversation from the list without
  deleting it.
- **ClawAI: Restore Archived Conversation**: brings an archived one back.

## Branch a conversation

**Branch from here** on any saved answer, or **ClawAI: Branch Conversation** from the
Command Palette, starts a new conversation that carries everything up to that answer.
The original is not touched, and each one shows a link to the other. A branch counts as
one new chat in your plan's daily limit, and both conversations work on the same files.
See [Branch a conversation](../wiki/features/conversation-branch.md).

## Export and recap

- **ClawAI: Export Transcript** saves a conversation as Markdown or JSON to a place
  you choose. Nothing is written until you pick the destination, and secrets are
  redacted.
- **ClawAI: Session Recap** gives a short summary of a run: the goal, how many
  tool calls it made, whether any failed, any findings that need attention, and what
  to do next.
- **ClawAI: Show Usage** shows what your account has used today, this week and this
  month, and which features are limited. When your backend supports it, it also
  shows the last 30 days, including a breakdown by model. What you use in the editor or the
  command line counts against the same limits as the web chat. See
  [Billing, usage, quotas and receipts](../wiki/features/billing-usage-receipts.md).
- **ClawAI: Show What I Did on a Day** opens a local page of your own commits and
  conversations for a day, and **ClawAI: Summarize the Day with AI** adds a summary only if
  you ask. See [What did I do today](../wiki/features/daily-report.md).

## Keep going in a shorter conversation

**ClawAI: Compact Conversation** summarizes the conversation and continues in a
new one. The original stays in your history. See [Chat and the agent](chat-and-agent.md).

## Go back inside a conversation

**Rewind to here** on a message (or **ClawAI: Go Back to an Earlier Message…**) removes
every later message and continues from that point. **ClawAI: Create Checkpoint** and
**ClawAI: Restore a Saved Checkpoint…** remember and restore the files the agent
changed. See [Chat and the agent](chat-and-agent.md) and
[Runs, resume and rewind](../wiki/features/runtime-v2-runs.md).

If VS Code closes while a run is going, ClawAI tells you when you come back, can resume
the run, and never repeats a tool action that was already recorded.

## Resume from the web or another machine

**ClawAI: Resume Conversation from Another Surface** lets you pick up a
conversation that started somewhere else:

1. Run the command. You see your coding-agent conversations (from this or another
   machine, or from the command line) and your conversations from the ClawAI web
   app. Each is labeled **Coding agent**, **Coding agent (CLI)** or **Web**.
2. Pick one. If a reply may still be generating on another device, you are asked
   whether to **Stop That Run** or **Open Anyway**.
3. The conversation opens with its full history, and your next message continues
   it.

**Needs:** your ClawAI backend. If your backend is older, ClawAI falls back to a
rougher check for a run that is still active.

The list also has **Attach to a runner session...**, for work running on a machine
you set up as a runner. It shows the session's output and lets you continue in a
chat; see [Remote and automation](remote-and-automation.md).

Resume brings the conversation across, not your local files: the code on the other
machine stays there.

## Open in a new window

**ClawAI: Open Conversation in New Window** opens the same folder in a second VS
Code window and shows the conversation there, so you can keep it beside a different
set of files. It needs a folder open. Other useful layout commands:

- **ClawAI: Move Chat to Secondary Side Bar** keeps chat on the right while you
  browse files on the left. **ClawAI: Move Chat to Primary Side Bar** puts it back.
- **ClawAI: Toggle Focus View** (`Ctrl+Alt+F`) shows only the conversation and
  the message box. The `clawAI.viewDensity` setting keeps your choice.

## Other views in the sidebar

All of these are collapsed except the chat and, while it is needed, Getting Started.

- **Model & Route**: the model and routing choice for the next request.
- **Needs You**: approvals and questions waiting on you, plus runs that failed,
  are slow or are queued.
- **Agents and Runs**: chats, helper agents, background processes and schedules in one
  list, with **Open**, **Stop** and **Review Approval** on each row. See
  [Agents and Runs view](../wiki/features/agents-overview.md).
- **Tasks**: the agent's own to-do list for the current run.
- **Findings**: problems found by reviews, security checks and scanners.
- **Delivered Files**: files the agent produced for you.
- **Context**: what was sent for each request. See
  [Files and attachments](files-and-attachments.md).
- **Plugins**: installed plugins. See [Extend it](extend-it.md).
- **Specs**: your specs, in a trusted workspace. See [Chat and the agent](chat-and-agent.md).

## Review when

- A command, key or view of the conversation list or sidebar is added, renamed or removed.
- `clawAI.historyLimit` or `clawAI.viewDensity` changes its default.
- The resume or run-recovery behaviour changes.

Last verified: 2026-12-24 against version 1.148.0.
