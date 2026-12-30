# Chat and the agent

The chat box at the bottom of the ClawAI panel does several jobs. The **Run**
selector decides which one.

## Chat, agent, compare

| Run                 | What happens                                                                   |
| ------------------- | ------------------------------------------------------------------------------ |
| **Agent**           | The agent reads your project, proposes edits, runs checks, and works in steps. |
| **Chat**            | A plain conversation. Good for questions, explanations and ideas.              |
| **Compare**         | Sends one prompt to 2 to 5 models and shows their answers side by side.        |
| **Compare + Judge** | The same, and then one more model judges the answers.                          |

Use **Chat** when you want to talk. Use **Agent** when you want work done.
The agent needs a model that can call tools. If the model you picked cannot, the
panel tells you that an agent run will not edit files, and you can pick another
model. See [Models, routing, compare and judge](../wiki/features/models-routing-compare.md).

Other ways to start:

- `Ctrl+Shift+Enter` asks about the selected code.
- Right-click code and choose **Ask About Selection**, **Fix Selected Code** or
  **Review Selected Code**. Right-click a file in the Explorer for **Ask About
  File**.
- Fix a problem from where it shows: **ClawAI: Fix Problem** (on a problem in the
  editor), **ClawAI: Fix Failed Test with ClawAI**, **ClawAI: Fix Last Terminal
  Failure with ClawAI** and **ClawAI: Fix Selected Output with ClawAI** start a run with
  the message, file and lines already filled in. Every change still asks as usual.
  See [Fix with ClawAI](../wiki/features/fix-with-clawai.md).
- Type a comment such as `// add a retry here AI!` in a file and save it, and the
  agent does it; end it with `AI?` to ask a question. Only a comment you type counts.
  Off until you turn on `clawAI.commentRequests.enabled`. See
  [Ask from a code comment](../wiki/features/comment-requests.md).
- Type `@clawai` in VS Code's built-in Chat view.
- Send messages while a run is going. They queue up behind the active run.
- Press the Up and Down arrows in the empty chat box to reuse earlier prompts.
- Type `/` to see ready-made tasks such as `/verify`, `/debug`, `/fix-tests`,
  `/write-tests`, `/simplify`, `/interview` and `/security-review`, and panel shortcuts
  such as `/compact`, `/model`, `/undo` and `/usage`. See
  [Slash commands](../wiki/features/slash-commands.md) and [Extend it](extend-it.md).
- Speak instead of typing with the microphone button. See
  [Voice dictation](../wiki/features/voice-dictation.md).

### Under More settings

The **More settings** area of the chat box also has:

- **Context**: **Smart context** (the default), **Active file**, **Selection**,
  **Workspace** or **None**. It decides what ClawAI collects for a request. The
  **Context** view in the sidebar shows what was included and left out. In Agent
  mode the agent reads the workspace itself, so only **Smart context**, **Active
  file** and **Selection** (greyed out with nothing selected) are offered.
- **Web research**: **Automatic** (the default), **Off**, **Search**,
  **Search + fetch** or **Search + extract**. On Automatic the agent (or, in a plain
  chat, the ClawAI server) decides when to search. Off keeps the web out. A
  question or a search query goes to the ClawAI research service; your approval
  mode still decides whether the agent asks before each web call. See [Web research and crawl](../wiki/features/tool-web-research.md).
- **Theme**, **Output folders** (extra folders outside the project that you grant with
  the folder picker; the agent may only create and update files there) and
  **App connections** (the connection screen).

Slash commands such as `/verify` work in Agent, Chat and Compare alike. The
**Bookmarks** list closes with its Close button, Esc or a press outside it.

## Choosing a model

Compare and Compare + Judge send the models you tick (the list has a search box),
so the **Model** selector is hidden there.

The **Model** selector offers:

- **Automatic routing**: ClawAI picks a model for each request.
- A routing goal: **Local models only**, **Privacy first**, **Fastest reply**,
  **Strongest reasoning** or **Lowest cost**.
- A specific model from your account (cloud models, and local models your
  ClawAI backend serves).

Each model can show a cost band from `$` (cheap) to `$$$$` (dearest), and `0` for
free. A model outside your free allowance is dimmed, but you can still pick it. No
marks at all means the backend could not say.

If the list looks out of date, run **ClawAI: Refresh Models**. `Ctrl+Alt+M` opens
the model picker (**ClawAI: Select Model**). **ClawAI: Toggle Fast Mode** switches on the fast-reply goal and
quicker context gathering in one step, and switches back when you toggle again.

If your chosen model is busy, out of allowance or down, ClawAI can switch to the
models you list in `clawAI.fallbackModels` (empty by default), each tried once. With
none listed, you get a clear message instead. When a provider is only briefly down,
the run waits (15 seconds, then 60) and goes on with the same model first. See
[Provider outages](../wiki/features/provider-outages.md).

A second model can also look over what the agent changed. That is off by default; see
[Model team](#a-second-opinion-model-team) below.

## Effort and speed

- **Run size** (Low, Medium, High, Max, xHigh, Ultra) limits how much one run may
  spend: how many steps it takes, how many tools it uses, and how long it runs.
  **Low** is for quick edits (about 6 model turns, 10 tool calls, 5 minutes).
  **Ultra** is the default and gives the biggest budget (up to 100 model turns,
  250 tool calls and 2 hours). Pick a lower level to keep small jobs cheap and short.
- **Model effort** (Instant, Low, Medium, High, Extra high, Max) is how hard the
  model thinks. It starts on Instant and nothing is sent until you pick. Higher
  levels cost more. It works when your ClawAI server has the effort choice turned
  on, and the answer says so when the model used a lower level.
- **Live answer.** When your server has the preview turned on (off by default), an
  agent's answer is shown dimmed while it is written and the finished answer
  replaces it. If you press Stop meanwhile, the words already shown are charged.
- **Speed** (**Standard**, **Fast**, **Thorough**). With the model on automatic
  routing, Fast asks for a quicker, cheaper model and Thorough for a stronger,
  slower one. A model or router mode you picked is never changed. Fast also reads
  eight file details at once while gathering context. It never changes what is
  included or what needs approval.

## Modes and approval

There are two controls under **More settings**.

**Agent** decides whether the agent may act:

- **Auto**: the agent can make changes, within your approval level.
- **Plan mode**: read-only. You get a plan and nothing is changed.

The **permission mode**, beside Send, decides how often you are asked. **Shift+Tab** moves between Manual, Accept
edits and Plan:

| Mode                   | What it means                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Manual**             | The default. You approve each change and command. Reading your ordinary files does not ask.                         |
| **Strict**             | Asks every time and never reuses an earlier yes. Deleting, production and admin-level actions are refused outright. |
| **Accept edits**       | Routine file edits go through without asking. Commands and riskier actions still ask.                               |
| **Plan**               | Read-only. Anything that changes something is refused.                                                              |
| **Auto**               | Low-risk work inside the workspace goes through. Publishing, deleting and similar still ask.                        |
| **Bypass permissions** | Runs without asking, except deleting, admin and production actions. Dangerous. Paid media and desktop actions ask.  |

When a conversation has read something from the web, ClawAI asks before it changes a file or runs a command, in
every mode except Bypass permissions. A page can hold instructions that are not yours.

Some rules never change, whichever level you pick: untrusted workspaces are
read-only, secret-looking and private files are off limits, and your organization's
rules (if you belong to one) can lower the level you may choose but never raise it.
A project's own settings file can only make the level stricter, never looser: your
level comes from the selector (kept on this computer for each workspace) or your user
setting. See [Privacy and security](privacy-and-security.md) and
[Permission modes and approvals](../wiki/features/permission-modes-approvals.md).

### Files that always ask

Some files can run code later or change what the agent may do: editor tasks, git
hooks, CI files, package scripts, and ClawAI's own settings. The agent asks before it
writes one of them in every mode except Bypass permissions, even Auto, and another model cannot
answer for you. Add your own with `clawAI.protectedPaths`. See
[Protected files](../wiki/features/protected-paths.md).

### Let another model answer routine approvals

**ClawAI: Let Another Model Approve Routine Actions** turns on reviewed auto mode: a
second model you choose answers ordinary approvals such as editing a file or running
the tests. Deletes, pushes, protected files and anything unclear still come to you,
and **ClawAI: Show Who Approved What** lists every decision. Each review uses your plan
allowance, so there is a daily limit (`clawAI.reviewedAutoMode.maxQuestionsPerDay`,
200 by default). It is off by default (`clawAI.reviewedAutoMode.enabled`); turn it off
with **ClawAI: Stop Letting Another Model Approve**. See
[Reviewed auto mode](../wiki/features/reviewed-auto-mode.md).

### A second opinion (model team)

**ClawAI: Set Up Second-Opinion Models** picks one or two other models to review what
the agent changed. Your own model accepts, rejects or defers each remark with a
reason, and **ClawAI: Open Model Team Decision Log** shows what happened. You see each
model's cost class first, and you approve each provider before any code goes to it.
**ClawAI: Ask Other Models to Check My Git Changes** runs a review by hand;
**ClawAI: Stop Sending Code to Second-Opinion Models** withdraws consent and
**ClawAI: Turn Off Model Team** switches it off. Off by default. See
[Model team](../wiki/features/model-team.md).

## Approvals

When the agent needs a decision, an **Approval required** card appears in the
chat, and a notice tells you ClawAI is waiting. The **Needs You** view in the
sidebar lists everything waiting for you, across chats.

1. Read what the agent wants to do. The card shows the real effect: the full
   command, request, database statement, commit or typed text, with hidden
   characters spelled out and secrets hidden. A text too long for the card opens in
   full beside it, and a call that cannot be shown honestly is not run.
2. Choose **Approve** or **Reject**.
3. The first time ClawAI asks to read workspace files and draft edits (titled
   **Enable routine workspace access**), the button reads **Always allow in this
   workspace**. Choosing it is remembered for that folder, so this routine access is
   not asked again. Changing files and running commands still ask.

An approval only covers the action shown. The **Agents and Runs** view lists chats,
helper agents, background processes and schedules in one place, with **Open**, **Stop**
and **Review Approval** on each row.

## Plan first, then approve

For a large job, ask for a plan first.

- **Plan mode** (above) gives you a plan and changes nothing.
- **ClawAI: Open the Plan to Comment and Approve** shows the newest plan as a
  document. Comment on a line, edit a line, send your comments back, and approve with
  **ClawAI: Approve Plan and Start** only when it is right. Editing a plan after you
  approved it stops the work. See [Comment on a plan](../wiki/features/plan-comments.md).
- **ClawAI: New Spec** (or **New Spec from a GitHub Issue**) writes requirements, design
  and tasks into `<workspace>/.clawai/specs/` one file at a time, and you approve each.
  A task is ticked only after its check passed. See [Specs](../wiki/features/specs.md).
- **ClawAI: Generate Plan** asks the agent for a read-only plan and changes nothing.

## Work until your checks pass (goal mode)

**ClawAI: Work Until My Checks Pass (Goal Mode)**, or the **Goal mode** button above the
message box, lets you say what you want, how to check it is done, and three limits:
turns (1 to 100), minutes (1 to 120) and dollars (0.01 to 100). You add 1 to 12 checks:
a command that must succeed, or a statement you confirm yourself. The agent works turn
after turn until every check passes or a limit is reached, and you can press **Stop**
at any moment. The dollar limit counts the connector credit ClawAI takes from you; when
ClawAI reports no cost, the panel says the spend is unknown and only the turn and time
limits hold. Where ClawAI shows no credit at all, the token count holds the dollar limit. The last step can go a little over the spend limit. Goal mode does not
start in an untrusted workspace or in Plan mode. See [Goal mode](../wiki/features/goal-mode.md).

## Find the cause of a bug (debug mode)

**ClawAI: Start Debug Mode** asks what goes wrong and who reproduces it. The agent adds
temporary, tagged log lines, you reproduce the bug, and it reads the evidence and fixes
only the proven cause. ClawAI then searches for the tag and offers to remove any lines
left behind. See [Debug mode](../wiki/features/debug-mode.md).

## Stopping, undoing, rewinding

- **Stop**: the cancel button in the chat, or `Ctrl+Alt+Escape`.
- **Undo edits**: `Ctrl+Alt+Z` (**ClawAI: Undo ClawAI's Last Edit (One Step)**) undoes the last
  ClawAI edit, up to twenty deep.
- **See and undo a whole run**: **ClawAI: Show What ClawAI Changed** lists every file
  the agent edited with its file tools, most important first, and **ClawAI: Undo Files from
  ClawAI's Last Run…** undoes one file or all of them. A file changed only by a command
  may be missing from the list. A notice with a **Review changes** button appears after a
  run that changed files; turn it off with `clawAI.reviewAllChanges.notice`. See
  [Review all changes](../wiki/features/review-all-changes.md).
- **Go back to an earlier message**: on a saved message, choose **Rewind to here** to
  delete every later message in that conversation and continue from that point. You can also
  run **ClawAI: Go Back to an Earlier Message…** and pick the message. This cannot be
  undone, so you are asked to confirm. If you took a checkpoint at that message
  you can also choose **Rewind Conversation and Code**. You must wait for a running
  reply to finish first. A message that is still streaming has no button yet; reopen the
  conversation from History to see it.
  **Needs:** your ClawAI backend, which stores the conversation.
- **Checkpoints**: **ClawAI: Create Checkpoint** remembers the current state of the
  files the agent changed. **ClawAI: Restore a Saved Checkpoint…** puts them back, and can
  also rewind the conversation to the same moment. A restore goes through the
  normal preview and approval, so it can be undone too.
- **Branch**: **Branch from here** on a saved answer (or **ClawAI: Branch Conversation**)
  starts a new conversation with everything up to that answer; the original is not
  touched. See [Sessions and history](sessions-and-history.md).

## Project rules and notes

Each agent run starts with a short summary of the workspace's `CLAUDE.md` (or `AGENTS.md`): its title, its sections and the rules listed under headings such as "never", "must" or "prohibitions", at most 3,000 characters. The agent is told to call `knowledge.context` (`task`, `search`, `read`) before changing code, which also finds a nested `CLAUDE.md` in the folder the task names. The summary is quoted as untrusted text and grants no tools or approvals. It is on by default; set `clawAI.loadKnowledge` to `false` to turn it off.

- **Rules for some files only.** Rule files in `<workspace>/.clawai/rules/` can say which
  files they are for, and ClawAI also reads the rule files you keep for Cursor, Cline,
  Copilot and Windsurf. A rule loads only when a matching file is in play. The
  `clawAI.scopedRules` setting is `all` (default), `clawai` or `off`; **ClawAI: Show the
  Rules in Use for the Current File** shows which ones apply. See
  [Rules for some files only](../wiki/features/scoped-rules.md).
- **Project notes.** After a run the agent may suggest one short note about your
  project. It is saved only when you accept the exact text (`clawAI.projectMemorySuggestions`,
  on by default; never while zero data retention is on). **ClawAI: Show Project Notes**
  lists, edits and deletes them and **ClawAI: Add Project Note** writes one by hand.
  See [Notes and memory](../wiki/features/knowledge-notes-memory.md).
- **After each edit.** ClawAI tells the agent which errors its edit added, up to 3
  repair rounds per file (`clawAI.afterEdit.checkProblems`, on by default). It can also
  format the file with your own formatter (`clawAI.afterEdit.format`, off by default).
  See [Checks after every edit](../wiki/features/after-edit-checks.md).

## Your conversations

Each row of the History view has **Rename**, **Archive** and **Delete** in its right-click menu.
Delete asks you to confirm, removes the conversation and its messages from your account for good,
and closes the tabs that show it. A window reload brings open chat tabs back.

## Long conversations

A meter above the message box shows how full the model's window is, what fills it, and
a **Summarize and continue** button. It appears when you pick a model yourself; with
automatic routing there is no window to measure, so there is no bar. See
[Context meter](../wiki/features/context-meter.md).

When a conversation gets close to its limit, the `clawAI.autoCompact` setting decides
what happens: `off` does nothing, `prompt` (the default) offers to summarize, and
`automatic` summarizes for you (it stops and asks after 3 in a row until you write a
message).
In `prompt` mode the offer is a card inside the chat ("Context nearly full") with
**Summarize and continue** and **Not now**, so it does not block the editor. If no
chat panel is open, a dialog asks instead.
**ClawAI: Compact Conversation** does it on demand (it always asks in a dialog): it
writes a summary and continues in a new conversation. The original is kept in your
history.

## Around the answer

- **Find, pin, quote, bookmark.** The row above the message box finds text in the
  conversation, and answers have buttons to quote, bookmark, and send code to a file.
  See [Chat navigation](../wiki/features/chat-navigation.md).
- **Diagrams and formulas.** Mermaid flowcharts and sequence diagrams, and TeX formulas,
  are drawn in the answer, offline; the source is always available. Other diagrams show
  their source. See [Diagrams and math in answers](../wiki/features/diagrams-and-math.md).
- **Improve my prompt.** The pen button beside the microphone rewrites a rough draft
  into a clearer request; you check it, can undo it, and send it yourself. See
  [Improve my prompt](../wiki/features/prompt-improver.md).
- **Suggested next message.** With `clawAI.suggestNextPrompt` on (off by default), a
  finished run offers one grey suggestion; press `Tab` to use it. It uses a little of
  your allowance, up to `clawAI.suggestNextPromptMaxPerDay` (50). **ClawAI: Ask a Side
  Question** is answered outside the conversation. See
  [Next message and side questions](../wiki/features/next-prompt-and-side-question.md).
- **Follow the agent.** With `clawAI.followAgent.enabled` the editor opens each file
  the agent reads or changes, without taking your focus; with `clawAI.keepAwake.enabled`
  the computer does not sleep while the agent works (at most 4 hours at a time). Both
  are off by default. See [Follow the agent and keep awake](../wiki/features/follow-agent-and-keep-awake.md).
- **Tab completion** is experimental and off (`clawAI.inlineCompletion.enabled`). It sends
  the code around your cursor to the model you choose and uses your allowance, up to
  `clawAI.inlineCompletion.maxRequestsPerDay` (50). See
  [Inline completion](../wiki/features/inline-completion.md).

## Runs that loop, hang or hit a network error

- **Repeated calls.** If the agent makes the exact same tool call again and again
  with nothing changing, the 3rd identical call is not run and the agent is told to
  take a different step. The 8th ends the run as failed with "The run was stopped:
  it made the same ... call 8 times and nothing changed." Only a successful change
  to the workspace resets the count. When different calls keep failing for one reason,
  the agent is told to change approach before the run is stopped.
- **No progress.** If the run stream carries only heartbeats for 10 minutes,
  the panel reconnects once from where it left off. If it is still silent for another 10
  minutes, the run fails with "The run stopped responding". A tool call that is still
  running (a long build or test) keeps the window open.
- **Short outages.** Reads are retried up to 3 times in 20 seconds. Sending a tool
  result is retried up to 8 times in 120 seconds, on timeouts, rate limits (408, 429)
  and gateway errors (502, 503, 504), and on dropped connections, waiting longer each
  time and honouring `Retry-After`. Starting a run is retried up to 4 times in 60
  seconds, and only when the server cannot have accepted it (a rate limit or a
  connection that never opened), so a lost reply never starts a second run. Other
  requests (steer, cancel, loading tools) are not retried.
- **If VS Code closes mid-run.** When you come back, ClawAI tells you, stops that run
  and never repeats the action it was in the middle of.

Related helpers: **ClawAI: Session Recap**, **ClawAI: Show Usage**, and
**ClawAI: Select Output Style** (see [Extend it](extend-it.md)).

## Review when

- A selector, mode or approval level in the chat box is added, renamed or changes what it does.
- A command or setting named on this page is added, renamed or changes its default or limit.
- The effort ladder in `src/core/effort-mode.ts` or the retry numbers in `src/backend/backend-retry.constants.ts` change.

Last verified: 2026-12-24 against version 1.148.0.
