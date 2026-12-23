# Commands reference

> All 152 commands of the ClawAI Coding Agent (`package.json` `contributes.commands`, version 1.148.0): the real id, the title the editor shows,
> the shortcut, where it appears besides the Command Palette, what it does and the page that explains it.
> Every title is prefixed "ClawAI: " in the palette. Open the palette with `Ctrl+Shift+P` and type "ClawAI".

## How to read this page

- **Keys** are the default keybindings (macOS uses Cmd for Ctrl). There are 12; see [the surfaces in webview-views-commands](webview-views-commands.md).
- **Also in** lists the menus that offer the command besides the palette. "palette: hidden" means the command is meant for a menu or a button only.
  "palette: when X" means the palette shows it only in that state; most commands wait for a trusted workspace (`clawAI.workspaceTrusted`).
- A command that switches a feature on (reviewed auto mode, CI watch, pull request review, model team, "Use My ClawAI Connections") says so in its page: the
  matching setting is read from your user settings only and each one stays off until you confirm it. Settings: [settings reference](settings-reference.md).
- The panel also takes slash commands (`/verify`, `/compact`, `/today` and more): see [slash commands](slash-commands.md). The command line has its own flags: see [HEADLESS](../../HEADLESS.md).

## Counts

- Commands in the manifest: 152. Listed here: 152.
- Hidden from the palette (`when: false`): 16.
- Commands with a default keybinding: 12.

## Ask, generate and review code

| Id                       | Title                              | Keys                             | Also in          | What it does                                                                    | Page                                                              |
| ------------------------ | ---------------------------------- | -------------------------------- | ---------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `clawAI.openChat`        | New Chat                           | Ctrl+Shift+A                     | editor title bar | Open a new chat tab in the ClawAI panel (also the `/clear` command).            | [chat-and-streaming](chat-and-streaming.md)                       |
| `clawAI.askSelection`    | Ask About Selection                | Ctrl+Shift+Enter (in the editor) | editor menu      | Ask about the selected code.                                                    | [chat-and-streaming](chat-and-streaming.md)                       |
| `clawAI.askFile`         | Ask About File                     |                                  | Explorer menu    | Ask about the open file, or a file picked in the Explorer.                      | [chat-and-streaming](chat-and-streaming.md)                       |
| `clawAI.askWorkspace`    | Ask About Workspace                |                                  |                  | Ask about the whole workspace.                                                  | [chat-and-streaming](chat-and-streaming.md)                       |
| `clawAI.generateCode`    | Generate Code                      |                                  |                  | Start an edit workflow that writes code; every change is shown as a diff first. | [edits-review-undo](edits-review-undo.md)                         |
| `clawAI.fixCode`         | Fix Selected Code                  | Ctrl+Alt+X (in the editor)       | editor menu      | Start an edit workflow that fixes the selected code.                            | [edits-review-undo](edits-review-undo.md)                         |
| `clawAI.reviewCode`      | Review Selected Code               | Ctrl+Alt+R (in the editor)       | editor menu      | Review the selected code with independent reviewers.                            | [code-review](code-review.md)                                     |
| `clawAI.generateTests`   | Generate Tests                     | Ctrl+Alt+U (in the editor)       |                  | Start an edit workflow that writes tests for the code in view.                  | [edits-review-undo](edits-review-undo.md)                         |
| `clawAI.generatePlan`    | Generate Plan                      |                                  |                  | Read-only workflow that answers with a plan; nothing is changed (also `/plan`). | [task-plan-goals-flagship](task-plan-goals-flagship.md)           |
| `clawAI.generateDocs`    | Generate Documentation             |                                  |                  | Start an edit workflow that writes documentation.                               | [edits-review-undo](edits-review-undo.md)                         |
| `clawAI.auditWorkspace`  | Audit Workspace                    |                                  |                  | Read-only workflow that audits the workspace and reports findings.              | [code-review](code-review.md)                                     |
| `clawAI.cancel`          | Cancel Active Request              | Ctrl+Alt+Esc                     |                  | Stop the active request.                                                        | [chat-and-streaming](chat-and-streaming.md)                       |
| `clawAI.undoLastEdit`    | Undo ClawAI's Last Edit (One Step) | Ctrl+Alt+Z                       |                  | Undo the last edit ClawAI made, one step at a time (also `/undo`).              | [edits-review-undo](edits-review-undo.md)                         |
| `clawAI.askSideQuestion` | Ask a Side Question                |                                  |                  | Ask a question that is answered outside the conversation.                       | [next-prompt-and-side-question](next-prompt-and-side-question.md) |

Registered in: `src/services/register-core-commands.ts`.

## Models

| Id                      | Title            | Keys       | Also in      | What it does                                                                         | Page                                                |
| ----------------------- | ---------------- | ---------- | ------------ | ------------------------------------------------------------------------------------ | --------------------------------------------------- |
| `clawAI.compareModels`  | Compare Models   |            |              | Send one prompt to 2 to 5 models and show the answers side by side.                  | [models-routing-compare](models-routing-compare.md) |
| `clawAI.judgeResponses` | Judge Responses  |            |              | Compare, then let one more model judge and rank the answers.                         | [models-routing-compare](models-routing-compare.md) |
| `clawAI.refreshModels`  | Refresh Models   |            | view toolbar | Reload the model list from your account.                                             | [models-routing-compare](models-routing-compare.md) |
| `clawAI.selectModel`    | Select Model     | Ctrl+Alt+M |              | Pick a model or a routing goal (also `/model`).                                      | [models-routing-compare](models-routing-compare.md) |
| `clawAI.toggleFastMode` | Toggle Fast Mode |            |              | Switch the fast-reply routing goal and quicker context gathering on or off together. | [models-routing-compare](models-routing-compare.md) |

Registered in: `src/services/register-core-commands.ts`, `src/extension.ts`.

## Project setup, rules and notes

| Id                           | Title                                      | Keys | Also in | What it does                                                                           | Page                                                      |
| ---------------------------- | ------------------------------------------ | ---- | ------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `clawAI.initializeWorkspace` | Set Up Project Rules (.clawai)             |      |         | Create the `.clawai` folder with starter rules in this workspace.                      | [context-and-clawai-folder](context-and-clawai-folder.md) |
| `clawAI.openGlobalRules`     | Open Global Rules                          |      |         | Open the rules that apply to every project of yours.                                   | [knowledge-notes-memory](knowledge-notes-memory.md)       |
| `clawAI.openGlobalSkills`    | Open Global Skills                         |      |         | Open the skills that apply to every project of yours.                                  | [knowledge-notes-memory](knowledge-notes-memory.md)       |
| `clawAI.selectOutputStyle`   | Select Output Style                        |      |         | Choose how answers are written (default, concise, explanatory, learning, or your own). | [knowledge-notes-memory](knowledge-notes-memory.md)       |
| `clawAI.showProjectNotes`    | Show Project Notes                         |      |         | Show the notes ClawAI keeps about this project.                                        | [knowledge-notes-memory](knowledge-notes-memory.md)       |
| `clawAI.addProjectNote`      | Add Project Note                           |      |         | Add a note about this project by hand.                                                 | [knowledge-notes-memory](knowledge-notes-memory.md)       |
| `clawAI.showRulesInUse`      | Show the Rules in Use for the Current File |      |         | List the rule files that apply to the current file and why.                            | [scoped-rules](scoped-rules.md)                           |

Registered in: `src/services/register-core-commands.ts`, `src/services/features/project-memory-feature.ts`, `src/services/features/scoped-rules-feature.ts`.

## Conversations, history and the panel

| Id                                   | Title                                    | Keys       | Also in         | What it does                                                                             | Page                                                                    |
| ------------------------------------ | ---------------------------------------- | ---------- | --------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `clawAI.exportTranscript`            | Export Transcript                        |            |                 | Save a conversation as Markdown or JSON, secrets redacted (also `/export`).              | [long-sessions-recovery](long-sessions-recovery.md)                     |
| `clawAI.showSessionRecap`            | Session Recap                            |            |                 | Short summary of a run: goal, tool calls, failures, what to do next.                     | [runtime-v2-runs](runtime-v2-runs.md)                                   |
| `clawAI.createCheckpoint`            | Create Checkpoint                        |            |                 | Remember the current state of the files the agent changed.                               | [edits-review-undo](edits-review-undo.md)                               |
| `clawAI.restoreCheckpoint`           | Restore a Saved Checkpoint…              |            |                 | Put a saved checkpoint back; goes through the normal preview and approval.               | [edits-review-undo](edits-review-undo.md)                               |
| `clawAI.rewindConversation`          | Go Back to an Earlier Message…           |            |                 | Delete every message after a chosen one and continue from there.                         | [runtime-v2-runs](runtime-v2-runs.md)                                   |
| `clawAI.resumeConversation`          | Resume Conversation from Another Surface |            |                 | Pick up a conversation that started on the web, the command line or another machine.     | [scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md) |
| `clawAI.groupConversation`           | Group Conversation                       |            |                 | File a conversation into a named group kept on this computer.                            | [webview-views-commands](webview-views-commands.md)                     |
| `clawAI.openConversationInNewWindow` | Open Conversation in New Window          |            |                 | Show the conversation in a second window of the same folder.                             | [webview-views-commands](webview-views-commands.md)                     |
| `clawAI.compactConversation`         | Compact Conversation                     |            |                 | Summarize the conversation and continue in a new one (also `/compact`).                  | [long-sessions-recovery](long-sessions-recovery.md)                     |
| `clawAI.toggleFocusView`             | Toggle Focus View                        | Ctrl+Alt+F |                 | Show only the conversation and the message box.                                          | [webview-views-commands](webview-views-commands.md)                     |
| `clawAI.renameChat`                  | Rename Conversation                      |            |                 | Rename a conversation.                                                                   | [webview-views-commands](webview-views-commands.md)                     |
| `clawAI.archiveChat`                 | Archive Conversation                     |            |                 | Hide a conversation from the list without deleting it.                                   | [webview-views-commands](webview-views-commands.md)                     |
| `clawAI.browseArchivedChats`         | Restore Archived Conversation            |            |                 | Bring an archived conversation back.                                                     | [webview-views-commands](webview-views-commands.md)                     |
| `clawAI.reopenClosedChat`            | Reopen Closed Chat                       | Ctrl+Alt+T |                 | Reopen the chat tab closed last.                                                         | [webview-views-commands](webview-views-commands.md)                     |
| `clawAI.moveChatToSecondarySideBar`  | Move Chat to Secondary Side Bar          |            |                 | Move the chat view to the Secondary Side Bar.                                            | [webview-views-commands](webview-views-commands.md)                     |
| `clawAI.moveChatToPrimarySideBar`    | Move Chat to Primary Side Bar            |            |                 | Move the chat view back to the Primary Side Bar.                                         | [webview-views-commands](webview-views-commands.md)                     |
| `clawAI.showUsage`                   | Show Usage                               |            |                 | Show what your account used today, this week and this month (also `/usage`).             | [billing-usage-receipts](billing-usage-receipts.md)                     |
| `clawAI.searchRunHistory`            | Search Run History                       | Ctrl+Alt+H |                 | Search past runs by goal and outcome; results open as a redacted summary.                | [runtime-v2-runs](runtime-v2-runs.md)                                   |
| `clawAI.pinConversation`             | Pin or Unpin a Conversation              |            |                 | Pin or unpin a conversation at the top of the list.                                      | [chat-navigation](chat-navigation.md)                                   |
| `clawAI.showDailyReport`             | Show What I Did on a Day                 |            |                 | Local page of your own commits and conversations for a day (also `/today`).              | [daily-report](daily-report.md)                                         |
| `clawAI.summarizeDailyReport`        | Summarize the Day with AI                |            | palette: hidden | Ask a model to summarize that day; used from the report page, not listed in the palette. | [daily-report](daily-report.md)                                         |
| `clawAI.branchConversation`          | Branch Conversation                      |            |                 | Start a new conversation that carries everything up to a chosen answer.                  | [conversation-branch](conversation-branch.md)                           |
| `clawAI.showFeatures`                | What Can I Do Here?                      |            | view toolbar    | The front door: what ClawAI can do, in eight groups, and run the one you pick.           | [show-features](show-features.md)                                       |

Registered in: `src/services/register-core-commands.ts`, `src/services/remote-session-commands.ts`, `src/extension.ts`, `src/services/register-reopen-closed-chat-command.ts`, `src/services/register-chat-view-placement-commands.ts`, `src/services/features/chat-navigation-feature.ts`, `src/services/features/daily-report-feature.ts`, `src/services/features/conversation-branch-feature.ts`, `src/services/features/show-features-feature.ts`.

## Attach things to a message

| Id                            | Title                        | Keys | Also in                                          | What it does                                                                  | Page                                |
| ----------------------------- | ---------------------------- | ---- | ------------------------------------------------ | ----------------------------------------------------------------------------- | ----------------------------------- |
| `clawAI.attachTerminalOutput` | Attach Terminal Output       |      |                                                  | Attach what a terminal printed to the message.                                | [terminal](terminal.md)             |
| `clawAI.attachBrowserState`   | Attach Agent Browser Page    |      |                                                  | Attach the page the agent browser is looking at.                              | [tool-browser](tool-browser.md)     |
| `clawAI.openTerminal`         | Open Run Terminal            |      |                                                  | Open the terminal where agent commands run.                                   | [terminal](terminal.md)             |
| `clawAI.attachFromEditor`     | Attach from the Editor       |      |                                                  | Attach open files, the selection or the Problems list to the message.         | [editor-readers](editor-readers.md) |
| `clawAI.attachDebugState`     | Attach Paused Debugger State |      | debug call stack menu; palette: when inDebugMode | Attach the state of a paused debugger (stack and variables); asks every time. | [editor-readers](editor-readers.md) |

Registered in: `src/services/attach-editor-commands.ts`, `src/services/composer-reference-commands.ts`, `src/extension.ts`.

## Remote control, runners, cloud sessions and channels

| Id                                   | Title                             | Keys | Also in | What it does                                                          | Page                                                                    |
| ------------------------------------ | --------------------------------- | ---- | ------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `clawAI.remoteControl.start`         | Start Remote Control              |      |         | Let ClawAI queue commands for this editor; each one asks first.       | [scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md) |
| `clawAI.remoteControl.stop`          | Stop Remote Control               |      |         | Stop remote control.                                                  | [scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md) |
| `clawAI.runner.register`             | Register This Machine as a Runner |      |         | Register this computer as a runner that takes jobs from ClawAI.       | [scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md) |
| `clawAI.pairDevice`                  | Pair This Editor From Your Phone  |      |         | Show a QR code and link to pair this editor with a phone.             | [channels-mobile-pairing](channels-mobile-pairing.md)                   |
| `clawAI.startCloudSession`           | Start Cloud Coding Session        |      |         | Send one coding command to an online runner and follow it.            | [scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md) |
| `clawAI.attachRemoteSession`         | Attach to Runner Session          |      |         | Follow a runner session that is already running, or see how it ended. | [scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md) |
| `clawAI.stopCloudSession`            | Stop Cloud Coding Session         |      |         | Stop a runner session that is still running.                          | [scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md) |
| `clawAI.manageScheduledTasks`        | Manage Scheduled Tasks            |      |         | Create, pause and delete tasks that run later inside the editor.      | [scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md) |
| `clawAI.manageRoutines`              | Manage Cloud Routines             |      |         | Create, pause and delete cloud routines (every 5 minutes to 7 days).  | [scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md) |
| `clawAI.configureSlackNotifications` | Configure Slack Notifications     |      |         | Set, test or remove the Slack webhook for run notices.                | [channels-mobile-pairing](channels-mobile-pairing.md)                   |
| `clawAI.runRemoteJob`                | Run Remote Job Now                |      |         | Start a job of a paired device now.                                   | [scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md) |
| `clawAI.showChannelWebhook`          | Show Channel Webhook              |      |         | Show the webhook address and secret for alerts into the editor.       | [channels-mobile-pairing](channels-mobile-pairing.md)                   |
| `clawAI.checkChannelInbox`           | Check Channel Inbox               |      |         | Check the channel inbox now.                                          | [channels-mobile-pairing](channels-mobile-pairing.md)                   |

Registered in: `src/services/remote-control-commands.ts`, `src/services/remote-session-commands.ts`, `src/services/register-core-commands.ts`, `src/services/integration-registration.ts`, `src/services/remote-channel-commands.ts`.

## Plugins, marketplaces and saved workflows

| Id                                | Title                                    | Keys | Also in                         | What it does                                                        | Page                                                                    |
| --------------------------------- | ---------------------------------------- | ---- | ------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `clawAI.managePlugins`            | Manage Plugins                           |      | view toolbar                    | List installed plugins.                                             | [plugins-hooks](plugins-hooks.md)                                       |
| `clawAI.browsePluginMarketplaces` | Browse Plugin Marketplaces               |      | view toolbar                    | Browse and install from plugin marketplaces.                        | [plugins-hooks](plugins-hooks.md)                                       |
| `clawAI.enablePlugin`             | Enable Plugin                            |      | view item menu; palette: hidden | Enable a plugin (Plugins view menu; hidden from the palette).       | [plugins-hooks](plugins-hooks.md)                                       |
| `clawAI.disablePlugin`            | Disable Plugin                           |      | view item menu; palette: hidden | Disable a plugin (Plugins view menu; hidden from the palette).      | [plugins-hooks](plugins-hooks.md)                                       |
| `clawAI.uninstallPlugin`          | Uninstall Plugin                         |      | view item menu; palette: hidden | Uninstall a plugin (Plugins view menu; hidden from the palette).    | [plugins-hooks](plugins-hooks.md)                                       |
| `clawAI.refreshPlugins`           | Refresh Plugins                          |      | view toolbar                    | Reload the Plugins view.                                            | [plugins-hooks](plugins-hooks.md)                                       |
| `clawAI.runSavedWorkflow`         | Run Saved Workflow                       |      |                                 | Run a saved agent graph from `<workspace>/.clawai/workflows`.       | [scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md) |
| `clawAI.saveMcpToken`             | Save MCP Server Token (Advanced Setup)   |      |                                 | Type an MCP server access token once; it is kept in secret storage. | [mcp-tokens](mcp-tokens.md)                                             |
| `clawAI.removeMcpToken`           | Remove MCP Server Token (Advanced Setup) |      |                                 | Remove a saved MCP server token.                                    | [mcp-tokens](mcp-tokens.md)                                             |

Registered in: `src/services/register-plugin-commands.ts`, `src/services/register-plugin-tree.ts`, `src/services/register-core-commands.ts`, `src/services/mcp-credential-commands.ts`.

## Fix, plan, review and merge

| Id                             | Title                                   | Keys | Also in                                                                                        | What it does                                                                                          | Page                                          |
| ------------------------------ | --------------------------------------- | ---- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `clawAI.postReviewComment`     | Post Review Comment to GitHub or GitLab |      |                                                                                                | Post a review comment to GitHub or GitLab.                                                            | [code-review](code-review.md)                 |
| `clawAI.fixDiagnostic`         | Fix Problem                             |      | palette: hidden                                                                                | Fix a problem from its lightbulb menu (hidden from the palette).                                      | [fix-with-clawai](fix-with-clawai.md)         |
| `clawAI.fixFailedTest`         | Fix Failed Test with ClawAI             |      | Test Results menu; palette: hidden                                                             | Fix a failed test from the Test Results message menu.                                                 | [fix-with-clawai](fix-with-clawai.md)         |
| `clawAI.fixTerminalFailure`    | Fix Last Terminal Failure with ClawAI   |      | terminal menu                                                                                  | Fix the last failed terminal command (needs VS Code shell integration).                               | [fix-with-clawai](fix-with-clawai.md)         |
| `clawAI.fixSelectedOutput`     | Fix Selected Output with ClawAI         |      | editor menu                                                                                    | Fix an error you selected in an Output panel.                                                         | [fix-with-clawai](fix-with-clawai.md)         |
| `clawAI.openPlanForComments`   | Open the Plan to Comment and Approve    |      | editor title bar                                                                               | Open the plan as a document to comment on and approve.                                                | [plan-comments](plan-comments.md)             |
| `clawAI.editPlanLine`          | Edit Plan Line                          |      | editor menu, editor title bar; palette: when resourceScheme == clawai-plan && workspaceTrusted | Edit one line of the plan.                                                                            | [plan-comments](plan-comments.md)             |
| `clawAI.sendPlanComments`      | Send Plan Comments                      |      | editor title bar                                                                               | Send your comments on the plan back to the agent.                                                     | [plan-comments](plan-comments.md)             |
| `clawAI.approvePlan`           | Approve Plan and Start                  |      | editor title bar                                                                               | Approve the plan and start the work.                                                                  | [plan-comments](plan-comments.md)             |
| `clawAI.addPlanComment`        | Add Plan Comment                        |      | plan comment; palette: hidden                                                                  | Add a comment to a plan line (comment thread button).                                                 | [plan-comments](plan-comments.md)             |
| `clawAI.deletePlanComment`     | Delete Plan Comments                    |      | plan comment; palette: hidden                                                                  | Delete the comments of a thread (comment thread title).                                               | [plan-comments](plan-comments.md)             |
| `clawAI.reviewMyChanges`       | Find Problems in My Git Changes         |      |                                                                                                | Read-only reviewers check your uncommitted work or the branch (also `/review`).                       | [review-my-changes](review-my-changes.md)     |
| `clawAI.clearReviewFindings`   | Clear Review Findings                   |      | palette: when reviewFindingsExist                                                              | Clear the findings from the Problems panel.                                                           | [review-my-changes](review-my-changes.md)     |
| `clawAI.resolveMergeConflicts` | Resolve Merge Conflicts                 |      |                                                                                                | Propose a resolution for each Git merge conflict; applied only after you approve.                     | [merge-conflicts](merge-conflicts.md)         |
| `clawAI.ciWatch.start`         | Watch CI and Fix Failures               |      |                                                                                                | Watch the CI checks of one commit and start bounded fix runs; turns the feature on after you confirm. | [ci-watch](ci-watch.md)                       |
| `clawAI.ciWatch.stop`          | Stop Watching CI                        |      | palette: when ciWatchRunning                                                                   | Stop watching CI.                                                                                     | [ci-watch](ci-watch.md)                       |
| `clawAI.reviewPullRequests`    | Check Pull Requests Waiting for Me      |      |                                                                                                | Check the pull requests waiting for your review; turns the feature on after you confirm.              | [pull-request-review](pull-request-review.md) |
| `clawAI.writeCommitMessage`    | Write Commit Message                    |      | Source Control title                                                                           | Write a commit message from the staged change (Source Control button).                                | [commit-message](commit-message.md)           |
| `clawAI.reviewAllChanges`      | Show What ClawAI Changed                |      |                                                                                                | One tab with every file the agent edited, most important first.                                       | [review-all-changes](review-all-changes.md)   |
| `clawAI.undoReviewedChanges`   | Undo Files from ClawAI's Last Run…      |      |                                                                                                | Undo one, several or all files of the last run.                                                       | [review-all-changes](review-all-changes.md)   |

Registered in: `src/services/integration-registration.ts`, `src/services/features/fix-with-clawai-feature.ts`, `src/services/features/plan-comments-feature.ts`, `src/services/register-review-my-changes.ts`, `src/services/register-merge-conflict-command.ts`, `src/services/features/ci-watch-feature.ts`, `src/services/features/pull-request-review-feature.ts`, `src/services/commit-message-command.ts`, `src/services/features/review-all-changes-feature.ts`.

## Agents, goals, specs and debugging

| Id                                | Title                                      | Keys                                                    | Also in                          | What it does                                                                                             | Page                                                          |
| --------------------------------- | ------------------------------------------ | ------------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `clawAI.openAgentsOverviewRow`    | Open Agent or Run                          |                                                         | view item menu; palette: hidden  | Open an agent or run (Agents and Runs view menu).                                                        | [agents-overview](agents-overview.md)                         |
| `clawAI.stopAgentsOverviewRow`    | Stop Agent or Run                          |                                                         | view item menu; palette: hidden  | Stop an agent or run (Agents and Runs view).                                                             | [agents-overview](agents-overview.md)                         |
| `clawAI.approveAgentsOverviewRow` | Show Approval Request                      |                                                         | view item menu; palette: hidden  | Show the approval request of a waiting run (Agents and Runs view).                                       | [agents-overview](agents-overview.md)                         |
| `clawAI.startGoalMode`            | Work Until My Checks Pass (Goal Mode)      |                                                         |                                  | State a goal, done checks and three limits; the agent works until the checks pass or a limit is reached. | [goal-mode](goal-mode.md)                                     |
| `clawAI.followAgent.toggle`       | Follow the Agent in the Editor (On or Off) |                                                         |                                  | Turn "follow the agent in the editor" on or off.                                                         | [follow-agent-and-keep-awake](follow-agent-and-keep-awake.md) |
| `clawAI.stopDesktopControl`       | Stop Desktop Control                       | Ctrl+Alt+Shift+Esc (only while desktop control is live) | palette: when desktopControlLive | Stop desktop control at once (only while it is live).                                                    | [desktop-screen](desktop-screen.md)                           |
| `clawAI.manageWorktrees`          | Manage Agent Worktrees                     |                                                         |                                  | List agent worktrees and remove finished ones safely.                                                    | [worktrees-ready-to-run](worktrees-ready-to-run.md)           |
| `clawAI.startDebugMode`           | Start Debug Mode                           |                                                         |                                  | Describe a bug; the agent adds tagged log lines and reads the evidence.                                  | [debug-mode](debug-mode.md)                                   |
| `clawAI.debugModeActions`         | Debug Mode Actions                         |                                                         | palette: hidden                  | Status bar menu of an active debug mode session (hidden from the palette).                               | [debug-mode](debug-mode.md)                                   |
| `clawAI.newSpec`                  | New Spec                                   |                                                         | view toolbar                     | Start a spec from a few words.                                                                           | [specs](specs.md)                                             |
| `clawAI.newSpecFromIssue`         | New Spec from a GitHub Issue               |                                                         | view toolbar                     | Start a spec from a GitHub issue.                                                                        | [specs](specs.md)                                             |
| `clawAI.nextSpecStep`             | Spec: Next Step                            |                                                         | view item menu                   | Write the next spec file (requirements, design, tasks).                                                  | [specs](specs.md)                                             |
| `clawAI.approveSpecStep`          | Spec: Approve This File                    |                                                         | view item menu; palette: hidden  | Approve the spec file in front of you (Specs view).                                                      | [specs](specs.md)                                             |
| `clawAI.reviseSpecStep`           | Spec: Ask for Changes                      |                                                         | view item menu; palette: hidden  | Ask for changes to a spec file (Specs view).                                                             | [specs](specs.md)                                             |
| `clawAI.runSpecTask`              | Spec: Run Next Task                        |                                                         | view item menu                   | Run the next open task of a spec.                                                                        | [specs](specs.md)                                             |
| `clawAI.runAllSpecTasks`          | Spec: Run All Open Tasks                   |                                                         | view item menu                   | Run every open task of a spec.                                                                           | [specs](specs.md)                                             |
| `clawAI.confirmSpecTask`          | Spec: Mark Task as Done                    |                                                         | view item menu; palette: hidden  | Mark a task done by hand (Specs view).                                                                   | [specs](specs.md)                                             |
| `clawAI.openSpecFile`             | Spec: Open File                            |                                                         | palette: hidden                  | Open a spec file (Specs view).                                                                           | [specs](specs.md)                                             |
| `clawAI.refreshSpecs`             | Specs: Refresh                             |                                                         | view toolbar                     | Reload the Specs view.                                                                                   | [specs](specs.md)                                             |

Registered in: `src/services/features/agents-overview-feature.ts`, `src/services/features/goal-mode-feature.ts`, `src/services/features/follow-agent-feature.ts`, `src/services/features/desktop-screen-feature.ts`, `src/services/features/worktree-setup-feature.ts`, `src/services/features/debug-mode-feature.ts`, `src/services/features/specifications-feature.ts`.

## Switches and second opinions

| Id                                      | Title                                      | Keys | Also in                                | What it does                                                 | Page                                        |
| --------------------------------------- | ------------------------------------------ | ---- | -------------------------------------- | ------------------------------------------------------------ | ------------------------------------------- |
| `clawAI.reviewedAutoMode.turnOn`        | Let Another Model Approve Routine Actions  |      |                                        | Choose a reviewer model and turn reviewed auto mode on.      | [reviewed-auto-mode](reviewed-auto-mode.md) |
| `clawAI.reviewedAutoMode.turnOff`       | Stop Letting Another Model Approve         |      |                                        | Turn reviewed auto mode off.                                 | [reviewed-auto-mode](reviewed-auto-mode.md) |
| `clawAI.reviewedAutoMode.showDecisions` | Show Who Approved What                     |      |                                        | Show who approved what.                                      | [reviewed-auto-mode](reviewed-auto-mode.md) |
| `clawAI.inlineCompletion.selectModel`   | Choose the Inline Completion Model         |      |                                        | Choose the model for inline Tab completion.                  | [inline-completion](inline-completion.md)   |
| `clawAI.inlineCompletion.togglePause`   | Pause or Resume Inline Completion          |      | palette: when inlineCompletion.enabled | Pause or resume inline completion.                           | [inline-completion](inline-completion.md)   |
| `clawAI.modelTeam.setUp`                | Set Up Second-Opinion Models               |      |                                        | Choose up to two helper models and consent per provider.     | [model-team](model-team.md)                 |
| `clawAI.modelTeam.turnOff`              | Turn Off Model Team                        |      | palette: when modelTeam.enabled        | Turn the model team off.                                     | [model-team](model-team.md)                 |
| `clawAI.modelTeam.reviewNow`            | Ask Other Models to Check My Git Changes   |      |                                        | Ask the helper models to check your uncommitted changes now. | [model-team](model-team.md)                 |
| `clawAI.modelTeam.openLog`              | Open Model Team Decision Log               |      | palette: when modelTeam.enabled        | Open the decision log of the last 20 reviews.                | [model-team](model-team.md)                 |
| `clawAI.modelTeam.withdrawConsent`      | Stop Sending Code to Second-Opinion Models |      | palette: when modelTeam.enabled        | Withdraw the consent to send code to the helper models.      | [model-team](model-team.md)                 |

Registered in: `src/services/reviewed-auto-mode.constants.ts`, `src/services/show-features-groups.ts`, `src/services/inline-completion.constants.ts`, `src/services/features/model-team-feature.ts`.

## Create files, images, audio, video and diagrams

| Id                            | Title                                         | Keys | Also in       | What it does                                                                                 | Page                                                          |
| ----------------------------- | --------------------------------------------- | ---- | ------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `clawAI.createFileFromAnswer` | Save Answer or Selection as PDF, Word, Excel… |      | editor menu   | Save an answer or selection as PDF, Word, Excel, PowerPoint and other files.                 | [file-creation](file-creation.md)                             |
| `clawAI.saveDiagramAs`        | Convert Mermaid Diagram to a File…            |      |               | Convert a Mermaid diagram to draw.io, Excalidraw, PlantUML, SVG and other files.             | [diagram-files](diagram-files.md)                             |
| `clawAI.drawDiagram`          | Draw a Diagram of This Folder or File         |      | Explorer menu | Draw a diagram of a folder or file (names or text go to the model you chose).                | [diagram-files](diagram-files.md)                             |
| `clawAI.createImage`          | Create an image with ClawAI                   |      |               | Make an image with a model of your account.                                                  | [media-creation](media-creation.md)                           |
| `clawAI.createAudio`          | Create an audio clip with ClawAI              |      |               | Make an audio clip with a model of your account.                                             | [media-creation](media-creation.md)                           |
| `clawAI.createVideo`          | Create a video with ClawAI                    |      |               | Make a short video with a model of your account.                                             | [media-creation](media-creation.md)                           |
| `clawAI.explainSymbol`        | Explain This Symbol                           |      | editor menu   | Read-only page: what a name does and who uses it.                                            | [explain-symbol-and-code-map](explain-symbol-and-code-map.md) |
| `clawAI.codeMap`              | Draw a Code Map                               |      |               | Clickable map of steps that answers "how does X work"; links are checked against real files. | [explain-symbol-and-code-map](explain-symbol-and-code-map.md) |

Registered in: `src/services/features/file-creation-feature.ts`, `src/services/features/diagram-export-feature.ts`, `src/services/features/media-creation-feature.ts`, `src/services/features/symbol-explainer-feature.ts`, `src/services/features/code-map-feature.ts`.

## Platforms and connections

| Id                                 | Title                           | Keys | Also in | What it does                                                                          | Page                                                    |
| ---------------------------------- | ------------------------------- | ---- | ------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `clawAI.startPlatformWorkflow`     | Start a Platform Workflow       |      |         | Run one of 26 ready-made jobs on your connected platforms.                            | [platform-workflows](platform-workflows.md)             |
| `clawAI.connectPlatform`           | Connect a Platform              |      |         | Pick a platform from the list and add it as an MCP server.                            | [connect-a-platform](connect-a-platform.md)             |
| `clawAI.listPlatforms`             | Show Connected Platforms        |      |         | Show the connected platforms.                                                         | [connect-a-platform](connect-a-platform.md)             |
| `clawAI.disconnectPlatform`        | Disconnect a Platform           |      |         | Remove a connected platform.                                                          | [connect-a-platform](connect-a-platform.md)             |
| `clawAI.importFromOtherAgents`     | Import From Other Coding Agents |      |         | Bring in Claude Code and Gemini CLI skills, commands, agents and project MCP servers. | [import-from-other-agents](import-from-other-agents.md) |
| `clawAI.undoImportFromOtherAgents` | Undo Import From Other Agents   |      |         | Undo the last import.                                                                 | [import-from-other-agents](import-from-other-agents.md) |
| `clawAI.connections.open`          | Open My Connections             |      |         | Open the connections page of your ClawAI account in the browser.                      | [clawai-connections](clawai-connections.md)             |
| `clawAI.connections.use`           | Use My ClawAI Connections       |      |         | Let the agent use the platforms connected in your ClawAI account.                     | [clawai-connections](clawai-connections.md)             |

Registered in: `src/services/features/platform-workflows-feature.ts`, `src/services/features/platform-connections-feature.ts`, `src/services/features/import-settings-feature.ts`, `src/services/clawai-connections.constants.ts`.

## Account, privacy and diagnostics

| Id                                 | Title                          | Keys | Also in | What it does                                                              | Page                                                                        |
| ---------------------------------- | ------------------------------ | ---- | ------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `clawAI.connect`                   | Connect                        |      |         | Sign in through the browser (ClawAI never sees your password).            | [accounts-and-sign-in](accounts-and-sign-in.md)                             |
| `clawAI.logout`                    | Log Out                        |      |         | Sign out and forget the session on this computer.                         | [accounts-and-sign-in](accounts-and-sign-in.md)                             |
| `clawAI.setTelemetryHeaders`       | Set Telemetry Headers          |      |         | Store the headers for your OTLP endpoint in the OS credential store.      | [telemetry-diagnostics-feedback](telemetry-diagnostics-feedback.md)         |
| `clawAI.sendFeedback`              | Send Feedback                  |      |         | Send feedback to ClawAI.                                                  | [telemetry-diagnostics-feedback](telemetry-diagnostics-feedback.md)         |
| `clawAI.showLogs`                  | Show Logs                      |      |         | Open the extension log.                                                   | [telemetry-diagnostics-feedback](telemetry-diagnostics-feedback.md)         |
| `clawAI.changePassword`            | Change Password in Browser     |      |         | Open the web page where an account that must change its password does it. | [password-change-and-plugin-schemas](password-change-and-plugin-schemas.md) |
| `clawAI.resumeAfterPasswordChange` | Continue After Password Change |      |         | Continue after the password was changed in the browser.                   | [password-change-and-plugin-schemas](password-change-and-plugin-schemas.md) |
| `clawAI.diagnosticReportsToggle`   | Turn Failure Reports On or Off |      |         | Turn failure reports on or off.                                           | [failure-reports](failure-reports.md)                                       |
| `clawAI.diagnosticReportsPreview`  | Preview Failure Reports        |      |         | Preview what a failure report would contain.                              | [failure-reports](failure-reports.md)                                       |
| `clawAI.diagnosticReportsSent`     | View Sent Failure Reports      |      |         | View the reports already sent.                                            | [failure-reports](failure-reports.md)                                       |
| `clawAI.diagnosticReportsDelete`   | Delete Failure Reports         |      |         | Delete failure reports.                                                   | [failure-reports](failure-reports.md)                                       |

Registered in: `src/services/register-core-commands.ts`, `src/services/integration-registration.ts`, `src/services/password-change-notice.constants.ts`, `src/services/features/diagnostic-reports-feature.ts`.

## Where the code and tests are

- Registration: `src/extension.ts` and the `register-*.ts` and `*-commands.ts` modules in `src/services/`; features that come as one unit register their commands from `src/services/features/*-feature.ts`.
- Tests: `tests/unit/contributed-commands.test.ts` (every command has a title, a translated title and a reference in source; every keybinding and menu entry points at a command that exists), the real-editor lane `tests/vscode-e2e/every-command.e2e.ts`, `tests/vscode-e2e/keybindings.e2e.ts`.
- `npm run package:audit` fails when a contributed command id appears in no file that calls `registerCommand`.
- Titles are translated in 12 languages (`package.nls.<lang>.json`): [localization-accessibility](localization-accessibility.md).

## Review when

- A command is added, renamed, removed, hidden or gets another keybinding in `package.json`. Rebuild this table from `contributes.commands`, `contributes.keybindings` and `contributes.menus`.
- `package.nls.json` changes a title.

Last verified: 2026-12-24 against version 1.148.0.
