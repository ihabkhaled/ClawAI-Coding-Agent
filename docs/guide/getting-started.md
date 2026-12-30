# Getting started

This page takes you from install to your first finished agent task.

## What you need

- VS Code 1.106 or newer.
- A ClawAI account. You sign in through your browser, so your password never
  enters VS Code.
- A folder open in VS Code, and that folder marked as trusted.

## 1. Install

1. Open the Extensions view (`Ctrl+Shift+X`).
2. Search for **ClawAI Coding Agent** (publisher `clawai`) and choose **Install**.
3. A **ClawAI** icon appears in the Activity Bar. You can also press
   `Ctrl+Shift+A` (**ClawAI: New Chat**) to open the chat.

On a Mac, use `Cmd` where this guide says `Ctrl` (for example `Cmd+Shift+A`,
`Cmd+Shift+Enter`).

## 2. Sign in

1. Open the ClawAI chat. Before you are signed in you see a connection screen.
2. Choose where ClawAI lives. **Backend** and **Frontend** are separate choices:
   - **Cloud** is the hosted ClawAI service. It is selected when you first see
     the screen, so leave it as it is to use the hosted service.
   - **Local** is a ClawAI stack running on your own machine. Pick this for both
     if you develop against a local stack. An install that used Local before
     1.118.0 stays on Local.
   - **Custom** lets you type another ClawAI address, for example your company's.
3. Choose **Connect to ClawAI**. Your browser opens on the ClawAI sign-in page.
4. Sign in there and approve VS Code. Return to the editor. The chat opens once
   sign-in succeeds.

Things to know:

- The whole sign-in has a two-minute limit. If it times out, choose **Connect**
  again to start fresh.
- Your session is kept in your operating system's secure credential store and is
  shared by all your VS Code windows.
- Local and Cloud keep separate sessions, so switching between them does not sign
  you out of the other one.
- If your account must change its password, ClawAI tells you in your language and
  opens the right page in your browser (**ClawAI: Change Password in Browser**).
  After you change it, run **ClawAI: Continue After Password Change**.

More on sign-in: [Accounts and sign-in](../wiki/features/accounts-and-sign-in.md).

## 3. Finish the setup checklist

The **Getting Started** view in the ClawAI sidebar lists what is left, in order. A
row stays on the list, ticked, once it is done. The whole view disappears when every
row is ticked, and comes back if you sign out or close the folder.

1. **Sign in to ClawAI.**
2. **Open a project folder.**
3. **Trust this workspace** (VS Code asks; you can also use **Workspaces: Manage
   Workspace Trust**).
4. **Load the model catalog.** This is done as soon as ClawAI has a list of models
   for your account. Leaving **Automatic routing** selected is fine.

VS Code also has its own walkthrough, **Get started with ClawAI** (open it from the
Welcome page). It has nine short steps: connect your account, ask your first
question, run an agent task, attach files, images and voice, review changes and
rewind, check and undo what the agent did, commit and open a pull request, connect
your tools, and discover skills, plugins, MCP and scheduled tasks. The last step has
a link to **ClawAI: What Can I Do Here?**

## 4. Your first chat

1. In the chat box, set **Run** to **Chat**.
2. Type a question, such as "Explain what this project does", and press
   `Enter` (or choose **Send**). `Shift+Enter` or `Ctrl+Enter` adds a new line.
3. The answer streams in. Open the **Context** view in the sidebar to see exactly
   which files ClawAI looked at.

Tip: select some code in the editor and press `Ctrl+Shift+Enter` to ask about just
that selection.

## 5. Your first agent task

1. Set **Run** to **Agent**.
2. Open **More settings** and check that **Approval** is **Ask for Approval**.
   This is the safest everyday choice and the default.
3. Ask for something small and concrete, for example: "Add a unit test for the
   `formatPrice` function."
4. Watch the progress in the chat. When the agent wants to change a file or run a
   command, an **Approval required** card appears. It shows the real effect: the
   full command, request or text, with hidden characters spelled out and secrets
   hidden. Read it, then choose **Approve** or **Reject**.
5. Look at the proposed changes. When the approval card offers **Review changes**,
   choose it to open them as normal VS Code diffs. When ClawAI shows an edit plan
   you can accept or reject each change on its own.
6. If you do not like the result, press `Ctrl+Alt+Z` (**ClawAI: Undo ClawAI's Last
   Edit (One Step)**). You can step back through the last twenty edits. To see and
   undo everything a run changed, run **ClawAI: Show What ClawAI Changed**.

Tips for good tasks:

- Name the file or function, and say what "done" looks like ("all tests pass").
- Start with **Plan mode** for anything large. The agent writes a plan and changes
  nothing. You can even comment on the plan before it runs. See
  [Chat and the agent](chat-and-agent.md).
- To stop a run at any time, use the **Cancel run** button or `Ctrl+Alt+Escape`
  (**ClawAI: Cancel Active Request**).

## 6. Connect your tools (optional)

**ClawAI: Connect a Platform** lets you pick GitHub, Jira, Notion, a database or one
of more than 200 other services from a list. ClawAI shows the exact address or
command, who publishes it and how you sign in before it saves anything, and every use
still asks you first. Some need an app or a token you create first; the list says so.
See [Extend it](extend-it.md).

## Next steps

- [Chat and the agent](chat-and-agent.md): models, modes, approvals, goals, rewind.
- [Files and attachments](files-and-attachments.md): point the agent at exactly
  the right code.
- [Troubleshooting](troubleshooting.md): if sign-in or models are not working.

## Review when

- A step of the Getting Started view or the VS Code walkthrough is added, removed or renamed.
- The sign-in screen, the default backend or the minimum VS Code version changes.

Last verified: 2026-12-24 against version 1.148.0.
