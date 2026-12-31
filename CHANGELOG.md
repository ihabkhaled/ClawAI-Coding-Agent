# Changelog

What changed in each release of ClawAI Coding Agent, newest first. The full engineering log is in [docs/releases/DETAILED_CHANGELOG.md](docs/releases/DETAILED_CHANGELOG.md).

## 1.196.0

- Fixed: the chat panel refused every audio file.
- Fixed: the extension refused files the server accepts: MKV, 3GP, M4V, HEVC, Opus, HEIC, AVIF, TIFF and BMP.
- Fixed: the agent question card, the new-chat and no-folder labels and the copy buttons stayed in English in all 12 other languages, and the French "Answer" button was missing its accent.
- Fixed: the colour squares in a donut chart's legend did not line up with their words.

## 1.195.0

- Fixed: Bypass permissions now asks before removing packages (`npm uninstall` and `npm prune`, and the same in pnpm, yarn, bun, pip, uv, cargo and other package managers), removing an editor extension, and commands that reset or delete hosted data (`supabase db reset`, `rails db:drop`, `manage.py flush`).
- Fixed: a run on the command line or the SDK, or a sub-agent, that returns no words and calls no tool is now reported as failed (exit 1) instead of done.
- Fixed: an upload that timed out could leave the file on the server. The agent now waits up to 3 minutes, and removes a file that the server answers with later. A dropped connection can still leave one behind.

## 1.193.0

- Fixed: Bypass permissions also asks about deleting forms it missed: PowerShell with options before `-Command`, package runners such as `npm exec rimraf`, more git, container, cloud and database commands, removing a worktree, and an MCP tool named for deleting. `git clean -n` no longer asks. It still reads text only and cannot see inside script files.
- Fixed: on the command line and the SDK, sub-agents, image reading and media creation use the picked model effort, and `runAgent` no longer passes on the live answer preview.
- Fixed: a large upload that is rate limited waits as long as the server asks, up to 30 seconds.
- Fixed: Enter while an input method is composing no longer sends or picks, Shift+Enter with the file suggestions open adds a line, and Enter answers a question's free text box.
- Fixed: a blank answer says the model returned nothing, instead of showing an empty card.
- Fixed: the effort levels (Low, Medium, High, Max, Ultra, xHigh) stayed in English in all 12 other languages, in the composer and in the line under an answer. They now use the web app's words.
- Fixed: the Persian texts wrote some numbers with Persian digits; every language now uses 0-9.

## 1.192.0

- Changed: Bypass permissions now asks before commands that read as deleting or needing administrator rights, such as `rm`, `sudo`, `git reset --hard` or a forced push. Ordinary commands still run. This reads the command's text and cannot see inside script files.
- Fixed: Bypass permissions now asks before a generated edit deletes a file. Before, that delete ran without a question.

## 1.191.0

- Fixed: in Arabic and Persian, a chart value with a Latin unit reads number first (`25.5 ms`), and a question that opens with a Latin word is laid out right to left.
- Changed: the Model effort level between High and Max is now called Ultra, as in the web app.

## 1.190.0

- Fixed: pressing Stop while an attachment was being sent or checked could leave the file, or a half-open upload, on the server. It is now removed.
- Fixed: the command line (`stream-json`) and the SDK no longer emit the live answer preview. That text is for the panel and may still be withdrawn.

## 1.189.0

- Added: on a server that supports it, a link you paste in a chat question is read, and an attachment too large for the model is read in parts, also in agent runs. Text read this way makes later changes ask first. Not used in bypass mode. From the command line and the SDK, links are read in `plan` mode.

## 1.188.0

- Security: a build tool dependency (`js-yaml`) moved to a fixed version. It is not part of the installed extension.

## 1.187.0

- Fixed: a chart fits a narrow panel. Its values were cut off behind a sideways scroll.
- Added: quotes, italics, struck words, lines and task boxes in an answer are drawn instead of shown as typed.
- Added: when a link's words name one web address and it opens another, the real one is written beside it.
- Fixed: answers in the sidebar now show their web sources and file cards. Before, only the conversation's own tab did.
- Fixed: a picture of a chart, a calendar, subtitles and other files the chat makes can be opened and saved. The editor refused them as "not a valid file".
- Fixed: an answer you stop is drawn at once, not only after the conversation is reloaded.
- Fixed: in a question from the agent, Arabic, Persian and Hebrew options read right to left, and a long unbroken option wraps instead of pushing the card off the panel.

## 1.186.0

- Changed: the rule that finds web links in an answer is written more plainly after a code scan. The same addresses become links.

## 1.185.0

- Added: tables in an answer are shown as tables, and a wide one scrolls on its own instead of widening the panel.
- Added: web links in an answer can be clicked. They open in your browser; only `http` and `https` addresses become links.
- Added: a chart block in an answer (bar, horizontal bar, line or donut) is drawn as a chart, with its values in words underneath.
- Added: under a saved answer, its web sources are listed, and a file or media it made has a card with Open and Save as.
- Added: a line under Output folders saying what they are.
- Added: **Model effort** (Instant, Low, Medium, High, Extra high, Max), separate from the old Effort control, which is now called **Run size**. It starts on Instant and nothing is sent until you pick. Higher levels cost more.
- Added: when your ClawAI server has the live answer preview switched on, the answer is shown dimmed while the model writes it, and the finished answer replaces it. It disappears when the model starts a tool call. The server has it off by default. If you press Stop while it is being written, the words already shown are charged.
- Changed: in Agent mode the context list offers only what changes a run (Smart, Active file, Selection); Selection is greyed out when nothing is selected.
- Changed: the Model picker is hidden in Compare and Compare + Judge, which send the ticked models, and the compare list has a search box.
- Changed: the bookmarks list has a Close button and closes on a press outside it.
- Changed: you can attach files up to 50 MiB each and 100 MiB per message (before: 25 and 50). Large files upload in pieces and retry only the piece that failed.
- Fixed: Arabic, Persian and Hebrew answers read right to left block by block, also when a sentence starts with an English name.
- Fixed: `/verify`, `/fix-tests` and the other slash commands now work in Chat and Compare, not only in Agent mode.
- Fixed: choosing Bypass permissions before your organization's policy has loaded now says that ClawAI keeps asking until it does.

## 1.184.0

- Changed: Enter now sends the message; Shift+Enter or Ctrl+Enter adds a new line.
- Changed: Bypass permissions now still asks before destructive, administrator and production actions.
- Changed: the agent carries on by itself while its task list has unfinished tasks. The new setting `clawAI.agent.autoContinueMax` (default 10, 0 turns it off) limits how many times.
- Fixed: the agent's task list was refused every time the agent wrote it, so it never showed. It is saved now.
- Fixed: a task with a slightly wrong status, or a file read or search carrying a field meant for another action, no longer fails.

## 1.183.0

- Changed: if the model you picked is retired by its provider, the agent moves you to its replacement and tells you which one.

## 1.182.0

- Added: in Compare + Judge you can pick the judge, from the same searchable model list (also in the Judge Responses command). Without a pick the first selected model judges, as before.
- Fixed: a local model as the first selected model no longer leaves the verdict unavailable.
- Changed: when there is no ranking the card says whether the judge did not answer or its reply could not be read.

## 1.181.0

- Fixed: code written between double backticks, so that it can hold a backtick itself, is shown as code.
- Fixed: a chat tab that is still loading no longer says "Disconnected" or shows the sign-in screen while you are signed in.
- Fixed: an extension that is closed while it is still starting no longer leaves the cross-window mailbox or the start-up session check running.

## 1.180.0

- Fixed: a development-only package (`minimatch`, used to build and lint) was updated for a new security advisory. Nothing in the installed extension changes.

## 1.179.0

- Changed: sign-in has one server choice that sets both the server and the web app. A custom server can name a different web app address, and App connections still sets the two apart.
- Changed: the model list has a search box, a second line saying why a model is marked, the effort levels and a Compare models link.
- Changed: the Compare, Model team, Browser check and approval cards follow the new design. Approval cards show the same lines in the same order.

## 1.178.0

- Fixed: a file delete or write with its fields at the top level, a call without `rootKey` in a one-folder workspace, and a patch that repeats its lines now run instead of failing. A write still has to name the hash it read.
- Fixed: Review changes on an approval card says when there is no diff to show instead of doing nothing, Approve and Reject stay in view under a long change, and a command card no longer shows a lone comma.
- Fixed: Esc now stops a run while the cursor is in an empty message box.
- Fixed: the bookmark star works on an answer that has just been written, and says so on screen when the answer is not saved yet.
- Fixed: a window reload or restart brings the chat tabs back on their conversations.
- Fixed: in a narrow side panel the model picker shows its name and the chat title stays readable beside the Bypass warning.
- Added: Delete Conversation, asked in a confirmation, and Rename, Archive and Delete on each History row.
- Fixed: Escape closes the goal mode form, and a refused attachment is named.
- Added: History, Rewind, Needs you, Agents and runs, Review findings, Delivered files, Specs, Plugins and MCP, Usage, Permissions, Server, Pair with phone and Settings open as pages inside the chat panel, from its More actions menu.
- Changed: one permission mode selector, at the bottom right of the message box, replaces the Approval and Agent mode lists. Shift+Tab switches between Manual, Accept edits and Plan; it never turns on Auto or Bypass permissions.
- Changed: Autonomous Scoped is now called Auto. Its safety limits are the same as before; nothing is allowed that was not allowed already.
- Changed: the microphone is next to the + button, and the + menu is short, with the other settings under More options.
- Added: a context usage ring with a breakdown, a count of running agents with Stop, and a line in the chat when the model changes.
- Added: three starting suggestions in an empty chat, finished runs and an Open Agents and Runs button in the agents list, and a short menu on the status bar item when signed in.
- Changed: the sign-in screen keeps the server choices under Use a different server.
- Changed: web research is Automatic by default. The agent gets the web tool and decides when to use it; Off removes it. Choosing a search mode no longer drops the agent to the older path.
- Changed: web search no longer asks in Auto Edit or Autonomous Scoped. Ask for Approval and Strict still ask, and fetching a page is asked as before.
- Changed: creating files and media is on by default. An image, a recording or a video is always asked about first, under Bypass permissions too; plain documents are made freely there.
- Changed: choosing nothing, or Automatic, no longer makes later writes ask. They ask once the web has really been read.
- Fixed: search and glob check where a link ends against your private-file rules too, and a written rule about reading covers search and glob.

## 1.177.0

- Fixed: a run started in Plan stays read-only until it ends, even when you switch to Auto for another chat while it works.
- Fixed: turning Bypass permissions (or any looser approval mode) off now applies to a run that is already working.
- Fixed: a declined Bypass permissions warning for a settings value is not asked again until that setting changes, and new runs no longer wait while the warning is open.
- Fixed: with several chat tabs, an approval card or question now shows only in the tab whose run asked (and in the sidebar).
- Fixed: with two runs at once, the changed-files box under an answer lists and undoes only that run's files. A file both runs changed is left alone and named.
- Fixed: Esc and Stop now stop a run that was resumed after the editor restarted.
- Fixed: a formula inside a table cell or a ~~~ code block no longer shows as a stray number.
- Fixed: bullets nested under a numbered list no longer take numbers of their own from that list.
- Fixed: scrolling up while a run works now stays there; new tool rows and the changed-files box no longer pull you back down.
- Fixed: + in the side panel starts the new chat in the side panel, and follow-ups typed there stay in one conversation.
- Fixed: hidden tool rows no longer show in an exported transcript or in the Rewind list.
- Docs: the README and Marketplace pictures show the current chat panel.
- Speed now does what it says: with the model on automatic routing, Fast picks a quicker, cheaper model and Thorough a stronger, slower one. A model you picked is never changed.
- Fixed: an agent run started with a slash command now tells the server what you typed, not the instructions the command expanded into.
- Fixed: search and glob no longer return a file reached through a link that leaves the folder, a file on the built-in secret list whatever `clawAI.exclude` says, or a file a written deny rule names. A path rule that may reach into a searched folder now asks.

## 1.176.0

- Changed: Ask mode no longer asks before it reads a named file or lists a folder inside the workspace. Search and glob still ask. Secret and credential files, documents and recordings (they are sent out to be read), another workspace folder, paths outside the workspace, the network, the terminal, anything a written policy names and Strict mode ask as before.
- Changed: Bypass permissions is confirmed by one red line in the panel where you picked it, with a Turn on button. While it is on, the line, the box border and the mode name stay red, and X turns it off.
- Fixed: a mode that a workspace setting or your organization holds back now says so. Turning it on removes the stricter workspace line.
- Added: "Allow for this run" on the approval card for ordinary workspace file writes in Ask mode. It ends with the run.
- Added: the ClawAI log records every change of approval mode.
- Fixed: an edit approval no longer prints the raw tool call beside the diff, and a single change has one Approve and one Reject.

## 1.175.0

- Fixed: a chat reopened from History reads in the order it happened, oldest first. It no longer shows tool requests and raw tool results as answers, or the instructions the agent put around your message.
- Fixed: an agent run started from the panel now tells the server what you typed, when the server accepts it.

## 1.174.0

- Fixed: an answer line that starts with three backticks and closes them on the same line no longer turns the rest of the answer into code, and a line that names a language no longer closes a code block early.

## 1.173.0

- Fixed: with Bypass permissions on, a command still asks when the organization or project policy names an effect it may have. A protected-file or outside-folder write also asks when the policy names `destructive`, because that preview does not say whether it deletes.

## 1.172.0

- Fixed: a waiting approval card no longer paints over the add (+) menu.

## 1.171.0

- The task list the agent keeps while it works shows in the answer as a live checklist ("Plan · 2 of 4") with done, current, pending and blocked steps, only in the answer of the run that set it.
- New approval mode, Bypass permissions: commands, edits (protected files included) and tools run without asking. It warns when you switch it on and shows a badge in the header while it is on. It is not available under an organization limit, and a workspace or folder setting cannot switch it on. Secret paths, Workspace Trust and policy denies still apply. Questions your organization or project policy requires, connected-app consent, remote-control and scheduled-job approvals still ask, and so does every desktop action: starting desktop control, sending screenshots and each action after them.
- Fixed: Auto Edit applies a reviewed edit without asking. Protected files, external output folders and changes after web text still ask.
- Fixed: the Plan approval mode refuses final diffs instead of asking to apply them.
- Bypass stays off until your organization's policy is loaded, and the Plan agent overrides it.
- Fixed: Auto Edit asks before deleting, before writing specs, diagrams or debug cleanup, and where a policy requires approval. The Plan agent writes no file.
- Fixed: command output and diffs on tool rows mask more secret assignments and hide the content of excluded files.
- Changed: a stored `BYPASS_PERMISSIONS` no longer counts as Autonomous Scoped. In your own settings it takes effect only after you accept the warning.
- Slimmer chat header in one row. The model card, token count and routing moved into the message box's add (+) menu, the Auto badge left the header, and the copyright line sits under the message box.
- One message box. Attach, dictate, focus view, goal mode, find, pin, quote, bookmarks and the context meter are in its add (+) menu; while you dictate, or when the context is nearly full, the control comes out of the menu.
- Messages are no longer cards. Your prompt is a soft bubble, and answers show headings, lists, code and bold, drawn as text only.
- The empty chat no longer shows the four suggestion cards.
- The approval card is no longer a pop-up: it sits at the end of the conversation, above the message box. A card that still waits stays visible if the panel disconnects.
- A smaller approval card with the command in a code block, and Approve first. What is asked, and when, is not changed by the card.
- History is grouped by day, and the model list is drawn by the panel.
- A finished answer shows how long it took ("Worked for"), with a box of the changed files, Review and Undo.
- The sentence the model writes before a tool call now shows as a plain line between the rows, and the "Summary" line that repeated the answer is gone. Only models that call tools natively write one.
- Tool calls made one after another are grouped under one "Explored" or "Worked" header with counts. A running group shows its latest three rows, a finished one folds, and a failure that was not later fixed keeps it open.
- A command row can show its output and an edit row its changes, with added and removed line counts. Both are cut to the latest or first lines, and a failed row opens by itself.
- While a run is working, one line at the bottom counts the seconds and says when nothing has arrived for a while.
- Esc stops the one working run on screen, when no menu, list, question or find bar is open and you are not typing in a field; with two it stops neither. An edit row offers Open diff and Revert (every change of the last run to those files, after a confirmation), and a long command output opens on its last lines with "Show all N lines" up to the size cap.
- A finished answer scrolls into view, unless you had scrolled up.
- Fixed: with parallel calls, "Waiting for your approval" could show on the wrong row.
- Fixed: shell, HTTP and command rows now say what they are about, and file paths are redacted like the rest.
- Fixed: a failed or denied row no longer uses the success word ("Deleted"), and a finished row no longer restarts its clock.
- Fixed: a message sent from the sidebar opened an empty tab; it now shows your message and answer.
- Fixed: a chat tab received other conversations' run details; each tab gets only its own.
- Fixed: "Continuing an interrupted run" came back after reload once the run ended or you switched conversation.
- Fixed: stopping a run replaced the answer text already on screen with the "cancelled" line. The text now stays.
- Fixed: in a narrow message box, the run mode and effort stay readable; only the model name shrinks.
- Fixed: a running turn has no footer, and "Connecting" clears once tool rows arrive.
- Fixed: each message and paragraph takes its own direction, so right-to-left text keeps its punctuation.
- Fixed: the answer footer shows the model's display name, and the approval card shows a translated kind label.
- The approval overlay no longer blurs the chat behind it, and the add (+) menu fits a 320px panel.
- Fixed: high-contrast themes show button borders.
- The model details appear once, in the add menu, labelled "Current model".
- The Bypass permissions warning is visible in the header, not behind a menu.
- Fixed: text such as `2**8` or `src/**` is no longer drawn bold, and fenced code inside a list keeps its indentation. The Markdown patterns are faster.
- Fixed: picking the conversation that is already open no longer reloads it.

## 1.169.0

- Each tool call is now one row in the chat timeline that updates in place: Reading becomes Read, a failed row shows why, and Stop ends the spinning rows.
- The separate run card is gone. A run resumed after a restart has its own turn in the chat, also when the panel is opened later, and always ends with a result, an error or stopped.
- Stop also settles the run card before attachment rollback, and repairs a late journal save instead of leaving it behind.

## 1.168.0

- Stop now always ends a run, even one stuck saving its journal, preparing or starting: it is released within 5 seconds. A hung journal save gives up after 30 seconds.

## 1.167.0

- A new extension icon that stays readable in the extensions list.
- A task no longer stops with "Runtime run exceeded its model turn budget" in the chat panel: when a run spends its step allowance after doing real work, the panel continues it in a new run on the same thread, up to 10 times. A run that did no successful step, or that you stopped, still ends.

## 1.166.0

- A command the agent runs and waits for is now stopped after ten minutes at most. Background commands and quality checks keep their own limits.

## 1.165.0

- The timeline now says how many steps are left when a run has used most of them, while there is still time to steer it.

## 1.164.0

- The run timeline now shows the command being run and the lines being read, counts the seconds on the current step, and says so when nothing has arrived for a while.
- Stop now stops the run at once, even while a command is still running.
- Higher step limits, and a clear message with what to do when a run uses them all.
- Token counts now show what the model calls really used (needs an up-to-date ClawAI server).

## 1.163.0

- The desktop image is now published and built in: screen control no longer needs you to name an image. A ClawAI admin must still allow it, and you need Docker or Podman.

## 1.162.0

- The desktop image safety check now looks through every folder of the image, so publishing it no longer stops there.

## 1.161.0

Screen control is released and on by default. **It does not work for anyone yet:** no desktop image is published, and a ClawAI admin must also allow it.

- **The agent can operate an app inside a separate container** with its own virtual screen, never your own desktop. It asks before it starts and before every action.
- **Three new settings:** Desktop Use: Enabled (on), Image (empty) and Allow Terminals (off). A project cannot change them. To switch it off, untick Enabled.
- **Not offered until it can work:** without a desktop image or your server's and organization's permission, the model is not told about the tool.

## 1.160.0

Screen control is checked on every build. It is still switched off.

- **The 55 misuse tests now run on every build**, on a fresh machine with a virtual screen. A build fails if one of them does not run, is skipped or fails.
- Nothing changes in how you use the extension.

## 1.159.0

Failure reports say where a run failed, and ask you to agree again.

- **A failure report now says where a run failed:** the kind of error and the step, both from fixed lists, and up to 8 function names with line numbers from the extension itself. No error text, paths, code or prompts.
- **Because more is sent, reports are off after this update** until you run **ClawAI: Turn Failure Reports On or Off** and agree. Nothing about a failure is sent before that.

## 1.158.0

The run journal tool can no longer change what a resume relies on.

- **Fixed: a journal save from the agent's tool could change a saved run's request, agent mode, state and tool call records.** On a run ClawAI can resume, the tool now writes only notes: labels, pin, references and the summary.

## 1.157.0

Two fixes to resumed runs.

- **Fixed: with project notes on, a resumed run still lost its routing mode and picked model.** 1.156.0 said this was fixed; it was not for that case.
- **Fixed: the run journal tool could overwrite how a run is resumed.** Only ClawAI writes that part now.

## 1.156.0

A resumed run keeps its routing mode and picked model.

- **Fixed: after a window reload, the sub-agents of a resumed run lost your routing mode and picked model,** and ran as automatic routing. ClawAI now saves both with the run and restores them.
- A run saved by an earlier version does not say how it was routed. Its sub-agents are started only when the composer shows local models only; otherwise they are not started and say why.

## 1.155.0

Sub-agents keep your routing mode, and delegating no longer fails on numbers the model made up.

- **Fixed: sub-agents ignored router modes such as local models only and privacy first.** 1.154.0 said this worked; it did not. A sub-agent's run now starts with your mode. If your ClawAI server cannot take it, the sub-agent is not started and says why.
- **Fixed: agent runs started from the composer or a command dropped the router mode too.** They now send it. On a server that cannot take it, they use the previous engine, which keeps the mode.
- **Fixed: changing the routing mode while a request ran could change the route of its sub-agents.** They follow the running request.
- **Fixed: a delegated task could be refused as "Runtime identity changed after task admission"** when the main model wrote the wrong identity numbers. ClawAI fills them in itself. A real change of account or workspace still blocks the task.
- **Fixed: Review My Changes reviewers could run on another route than the one shown,** when the model or mode changed while a chat request was running.

## 1.154.0

Sub-agents now work with your model and report back, and a picked model is never swapped.

- **Fixed: sub-agents ignored your picked model.** They now run with your model or router mode, as the main agent does. A model named by the main model is ignored.
- **Fixed: a sub-agent's answer never reached the main agent.** It does now; a partial or shortened answer says so, and text a sub-agent read from outside this machine makes later writes ask.
- **Fixed: a picked model that is gone was replaced without telling you.** It stays picked, a warning names it and nothing is sent until you choose another. A send never carries an empty model, and a new pick counts at once.
- **A file made in chat can be opened or saved from the editor,** from a message shown when the file is ready. A copy made to open it is readable only by you.
- **Fixed: an app question showed two cards,** and the model list stopped at 200 models.
- **Known, not new:** a delegated task can be refused as "Runtime identity changed after task admission" when the main model writes the wrong identity numbers for it.

## 1.153.0

The newer chat engine is now on for everybody, and goal mode counts real money.

- **The newer chat engine is on by default.** Chat, `@clawai`, side questions and the edit commands use it, also in an untrusted workspace for questions. To go back, set `clawAI.chat.useRuntimeV2` to `false`; the switch stays for one release. A server that is too old keeps the previous engine and says so.
- **Security: answers built from your apps or the web ask before later changes.** After a chat answer used a connected app, a search, a generated file, an attached file, a linked video or your saved memories, every edit and command in that conversation asks you first. The command line and SDK check this too when they continue a conversation; where nobody can answer, the change is refused.
- **Fixed: goal mode counted tokens as money.** It now counts the credit ClawAI charged. When ClawAI reports no cost, as for calls included in your plan, it says the spend is unknown. Where ClawAI shows no credit at all, the token count still holds the limit. A goal that can cost you nothing says once that the spend limit does not apply; the turn and time limits do.
- **Fixed: a server that could not yet run your request on the newer engine said nothing.** You are now told once per window, and the previous engine answers.
- **Fixed: Ask About Selection, Ask About This File, Fix Selected Code and Review Selected Code work again.** They read your editor before the chat opens, show the question and answer in the chat, and warn you when nothing is selected or no file is open. The selection and file modes of the chat box use your editor too, and Fix no longer opens a second empty tab on an older server. A command no longer loses its question and answer when its new chat tab is still loading.
- **Fixed: a run failed with "approval epoch is stale" after you changed which tools it may use,** for example by adding an allowed web host.
- **ClawAI now learns which version you run.** Requests to your ClawAI server carry the extension version, and no other host gets it. A redirect from that server is now an error that says to use the address it points to.

## 1.152.0

Text from outside can no longer change your files without you, git is safe after sandboxed commands, and the newer chat engine can do more.

- **Text from the web needs your approval before changes.** Once the agent has read a web page, a search result, a connected app, a pull request or a remote server, every edit and every command asks you first, in every mode, in the editor, on the command line and in the SDK. Where nobody can answer, the change is refused. Summaries, branches, resumed runs and helper agents keep this rule. Text you paste yourself cannot be recognised.
- **Security: git after sandboxed commands.** A sandboxed command could leave a git hook, filter or setting that later ran outside the sandbox. Unchanged hooks still run. If something changed since the agent's commands started, the editor asks you first and the command line refuses, naming the files. This covers every git and `gh` start, and the repository scripts your hooks begin with. Scripts that those scripts call are not checked.
- **Newer chat engine (still off by default).** With `clawAI.chat.useRuntimeV2` on, it also answers `@clawai` and runs the edit commands, takes long requests, searches the web, and works with your files, pictures, audio and connected apps. Before it changes something in a connected app, a card shows what will be sent: allow once, always allow, or deny. In a private run, nothing of that card is kept after the run. A server that is too old keeps the previous engine and says so.
- **Review changes on approval cards.** Edit the diff, or keep and reject single changes, before a file is written.
- **Fixed: `--max-spend` counted tokens, not money.** It now stops at the amount you give. For calls included in your plan the amount is an estimate.
- **Fixed: a review where every reviewer failed looked clean.** It now says the review did not run, and why.
- **Plan usage limit:** when the monthly limit is reached, the agent no longer tries other models.
- **For contributors:** the Node version is written once, in `.nvmrc`.
- **Screen control stays off.** It is not released; the safety work on it continues.

## 1.151.0

Signing in to your own server is safer, and a helper agent no longer stops when its model is unavailable.

- **Fixed: the sign-in form could show Cloud although your own server was saved.** Right after the editor started, the form kept the Cloud choice, so pressing Connect could sign you in to the wrong place. It now shows the saved server.
- **A helper agent falls back to another model.** If the model chosen for it cannot be used, it continues on the main agent's model and says so.
- **Command line: `--prompt-file`** reads a long request from a file.
- **For contributors:** a commit that changes code must change a document too, or say why not. The commit hook and CI check it.
- **Too many sign-in tries** now has its own explanation in the sign-in guide, with how long to wait.

## 1.150.0

Commands are safer by default, private files stay private in every way of running the agent, and several conversations can work at once.

- **Fixed: agent runs in the editor could fail before the first step.** The diagram tool, new in 1.148.0, described its input in a way the run refused, and so did the optional editor tool. Every tool is now checked before a release.
- **The command sandbox is on by default.** The agent's commands run in the strongest sandbox your computer has (bubblewrap on Linux, Seatbelt on macOS, Docker with an image you choose). Where there is none, such as Windows without Docker, commands run as before and say so. Change it with `clawAI.commandSandbox.mode`. On the command line, `--sandbox` is still your choice.
- **Private files stay private everywhere.** The command line, orchestrated runs, helper agents and the SDK now follow the private-files setting of your project, and `--private-exclude` adds more. A private file no longer shows up in git output, and a broken settings file stops the run instead of being ignored.
- **Several conversations at once.** Up to 8 conversations can run in one window (`clawAI.chat.maxConcurrentRuns`, 2 at first), each with its own Stop and approvals. Two of them cannot change the same file at the same time.
- **Your own limits.** How much the agent may search, read, list and run is now in your settings (`clawAI.limits.*`) or `--limit` on the command line.
- **The database tool is connected.** Save a connection with "ClawAI: Add database connection" and the agent can read from it. Passwords never reach the model.
- **Up to 20 files in one step.** The agent can change several files of one kind together: all of them, or none. It must read a file before it replaces it.
- **Clearer approval cards.** A card for a connected tool names the server, the tool and the places it will reach. Hidden or reordering characters are spelled out, right-to-left text reads correctly, and Reject has the focus on risky requests.
- **Fixed:** hooks for the start and end of a request now run once per request; settings with a number out of range are brought back into range; a pull request review interval above two hours is kept; the contract check compares the items of a list; desktop control starts reliably in its Linux container.
- **Safer sign-in:** the page that finishes a sign-in on your computer refuses requests meant for another address.
- Tab completion and desktop control stay off until you turn them on.

## 1.149.0

The documentation now covers the whole extension, and every page was checked against the code.

- **Every command, setting and agent tool is listed** with its name, default and where to read more: see the commands, settings and tools reference pages in `docs/wiki/features/`.
- **A map of the code** (`context/module-map.md`) says what each folder does, who calls it and where its tests are.
- **A register of what was promised** (`docs/wiki/requirements/`) shows for each item whether it is done, partly done, built but switched off, or missing.
- **Nine more decision records**, the history up to today, and the lessons of the last releases.
- **Corrected:** outdated limits, command names, file names and release steps across the guide and the wiki. The user guide and the tool pages describe the behaviour of this version.

With the current ClawAI service, a request that finished its work and ends by offering a next step is no longer reported as failed.

## 1.148.0

1.147.0 was not published, so this release also brings everything listed under it.

- **Fixed: a follow-up could hang on "searching the workspace".** On a slow disk or a large project, a search read files one by one with no limit, and the run died before it ended. Searches now read many files at once and answer within 20 seconds with what they found; if even listing the files takes that long, the agent is told to look in one folder, and a file tool that does not answer is stopped after one minute so the agent goes on another way.
- **Fixed: narrower searches were refused.** The agent can now search or list one folder, or search one file.
- **Fixed: "Context full" appeared far too early.** The panel added up what every step sent, and each step sends the conversation again, so a short run could look like 700,000 tokens. It now shows what the model's window really holds; hover it for the total sent.
- **A command you set to run after the agent's tool calls** runs once per batch of edits, stops when you press Stop, and if it fails the agent is told and can fix it.
- **Database reads are read-only on the server too.** On PostgreSQL, MySQL, CockroachDB, Oracle and SQLite, a read that hides a write inside a function is now refused by the database itself.
- **Safer sandbox and desktop control.** Under bubblewrap, a command with the network off can no longer reach Docker or other local sockets under `/run`. Stop also discards a desktop picture that finished uploading after it.
- **Clearer words** in several languages, and in the messages for goal and debug mode.

## 1.147.0

### New and on

- **A front door: "ClawAI: What Can I Do Here?"** lists what ClawAI does in eight groups (Ask, Change, Review, Undo, Connect, Create, Automate, Settings) and runs the one you pick. It is also in the chat's "More actions" menu and in the last Getting Started step, and Getting Started has two new steps: "Connect your tools" and "Check and undo what the agent did". Commands that only make sense in one state (Approve Plan, Stop Watching CI, the model team and reviewed auto mode switches) now show in the palette only then. Several commands have clearer names (their ids and keybindings are unchanged), for example "Find Problems in My Git Changes", "Show What ClawAI Changed" and "Undo ClawAI's Last Edit (One Step)".
- **Connect a Platform.** Pick from more than 200 ready-made platform entries (GitHub, Jira, Notion, Sentry, AWS, PostgreSQL and more). ClawAI shows the exact address or command, the publisher and the sign-in before it saves anything, you can list and disconnect them, and every use still asks. Some need an app or a token you create first (the list says "Needs your own app"). We checked the addresses against each vendor's pages, not a full sign-in for every entry, so the list says "Not tested yet": tell us when one fails. Hosted servers can now sign you in through your browser without a client id, and servers that need an access token keep it in secret storage ("Save MCP Server Token"). "Start a Platform Workflow" runs one of 26 ready-made jobs on your connected platforms.
- **Fix with ClawAI** starts a fix from a problem, a failed test, the last terminal failure (needs VS Code shell integration) or selected output, with the message, file and lines filled in. Every change still asks as usual.
- **See, review and undo.** "Show What ClawAI Changed" lists every file edited with the agent's file tools, most important first, and undoes one file or all of them; files changed by commands may be missing. "Find Problems in My Git Changes" checks your uncommitted work or branch before you push, shows the size and cost class first, and you can cancel. "Resolve Merge Conflicts" suggests a resolution for each conflict, says why, and changes files only after you approve.
- **Approval cards show the real effect** of every tool: the full command, request, database statement, commit or typed text, with hidden characters made visible and secrets hidden. Text too long for the card opens in full beside it, and a call that cannot be shown honestly is not run. When ClawAI shows an edit plan for approval you can accept or reject each change on its own; file edits made step by step in an agent run are still approved one call at a time.
- **Comment on a plan before it runs.** Open the plan as a document, comment on lines or edit them, send the comments back and approve when it is right. Editing an approved plan stops the work.
- **Goal mode.** Tell ClawAI what you want, how to check it is done, and limits for turns, time and spend; it works until your checks pass or a limit is reached. The last step can go a little over the spend limit. You can stop it at any moment.
- **Chat and answers.** The panel shows how full the model's context window is, when you pick a model yourself (with automatic routing there is no bar), and offers to summarize when it is nearly full. Flowcharts and sequence diagrams and formulas are drawn in the answer, offline; other diagrams show their source. Find text in a conversation (Ctrl/Cmd+F), pin, quote and bookmark answers, branch a conversation from any answer, and type `/` for ready-made commands (`/verify`, `/simplify`, `/fix-tests`, `/today` and more). A repository can no longer replace a built-in slash command.
- **Files stay private.** Files you list in `.clawai/ignore`, `.cursorignore`, `.aiexclude`, `.codeiumignore`, `.clineignore`, `.geminiignore` or `clawAI.exclude` are no longer opened, searched, listed, changed or sent by ClawAI's own file tools, in the editor, the command line and the SDK. A terminal command can still read them.
- **Rules and notes.** ClawAI reads rule files that name the files they are for (`.clawai/rules`, and the rules you keep for Cursor, Cline, Copilot and Windsurf, plus `AGENTS.md` and `CLAUDE.md` in subfolders) and loads each only when a matching file is in play. After an edit ClawAI tells the agent about new errors the edit caused (up to 3 rounds per file). ClawAI can suggest a short note about your project; it is saved only if you accept.
- **Debug mode, specs and imports.** Debug mode adds temporary tagged log lines, waits for you to reproduce the bug, reads the evidence and fixes the proven cause. Specs write requirements, design and tasks in `.clawai/specs/` and tick a task only after its check passed. "Import From Other Coding Agents" brings in your Claude Code and Gemini CLI skills, commands, sub-agents and project MCP servers, shows each item first, and can be undone.
- **More in the editor.** A Source Control button writes the commit message; a button in the message box can rewrite your draft (you check it and send it); "Explain This Symbol" and "Draw a Code Map" answer questions about your code with links checked against your files; "Manage Agent Worktrees" removes finished worktrees safely; "Agents and Runs" shows everything running, scheduled or waiting for you; after the agent checks a page in its browser, the conversation shows one report you can comment on.
- **Command line and SDK.** Text can be piped in (`git diff | clawai -p "Review this"`), answers can be checked against a JSON Schema, saved to a file, printed alone, and stopped at a spend limit (`--max-spend`; set one, because one command can run several full runs). `clawai chat` keeps a conversation in the terminal. Runs wait out a short provider outage, and the first push of a new branch is no longer reported as failed after it succeeded.
- **Safer recovery.** If VS Code closes while the agent is using a tool, ClawAI tells you when you come back, stops that run and never repeats the action. A run that only reports "thinking" can no longer hang without end. If your account must change its password, ClawAI says so in your language and opens the right page.
- **Fixed:** long files and scripts can be approved again in Ask mode; reviewed auto mode now works and respects your approval hooks; database statements hidden behind a read word are stopped; automatic pull request review no longer sends excluded files or private keys; import undo can no longer be steered by a cloned repository.
- **Nothing you paid for is lost.** An image, audio or video that was made but could not be saved is kept in your account, and "Save again" saves it without paying twice.
- **More pasted keys are hidden** (npm, GitLab, Google, Stripe, SendGrid) before text goes to a model.
- **Daily limits you can change** for reviewed auto mode questions, automatic pull request reviews and suggested next messages.

### New, off until you turn it on

- **Let another model approve routine actions** (reviewed auto mode): a second model you choose answers ordinary approvals such as file edits and test runs. Deletes, pushes, protected files and anything unclear still come to you, and you can see who approved what. Each review uses your plan allowance.
- **Second-opinion models** ("Set Up Second-Opinion Models"): one or two other models review what the agent changed, your own model accepts, rejects or defers each remark with a reason, and you open the decision log. You see each model's cost class first, set the limits, and approve each provider before any code goes to it.
- **Watch CI and fix failures** and **check pull requests waiting for you**: each is off until you press its command and choose Turn On, which says what it costs and sends. Both ask before every push or comment, never merge, and each fix run or review uses your plan allowance.
- **Create files and media.** "Save Answer or Selection as PDF, Word, Excel…" makes PDF, Word, Excel, PowerPoint, OpenDocument, RTF, EPUB, CSV, JSON, web page, Markdown, text and ZIP files and works with one confirmation. The agent can do it too after you turn on `clawAI.tools.createFilesEnabled`. Diagram files (draw.io, Excalidraw, Mermaid, PlantUML, Graphviz, D2, Structurizr, SVG) are made on your computer, but "Draw a Diagram" sends file names or text to the model you chose. Images, audio and short videos (`clawAI.tools.mediaCreationEnabled`) use your plan and ask first; stopping also stops them on the server.
- **Ask from a code comment** (`// add a retry AI!`, only comments you type), **a suggested next message** (Tab to accept), **tab completion** (experimental, no speed measured, uses your allowance), **follow the agent in the editor**, **keep the computer awake**, **let the agent look at your open files, terminal and a paused debugger** (terminal and debugger reads ask every time) and **failure reports** (only codes, tool names, versions and counts; you can preview, view and delete them).
- **Use my ClawAI connections:** the agent uses the platforms you already connected on the ClawAI website, with no token on your computer; every call still asks. It appears once your ClawAI server supports it.
- **A command sandbox you choose** (`--sandbox` in the command line; offered once on Linux and macOS, nothing turns on by itself) with allowed and never-allowed sites, read-only SSH looks and API contract checks in the command line, and the newer engine for a plain chat with no context attached (`clawAI.chat.useRuntimeV2`, new and not yet tried with real browsers or every server).
- **Test your pages in Firefox, Chrome or Edge** as well as Chromium, on phone, tablet, laptop and desktop sizes, in dark or light mode and in a forced right-to-left layout. This is new and not yet tried with real browsers.

### What changes for you

- **Browser files expire.** Reports, screenshots, PDFs, traces and downloads saved by the agent's browser are now deleted after 7 days (`clawAI.browserEvidence.retentionDays`, 1 to 30). They were kept for ever before. Files from before this version are never deleted without asking: ClawAI asks once ("Keep them" or "Delete them") and deletes none of them until you answer.
- **A blocking hook that crashes or times out now refuses the action** instead of letting it through. Hooks can also react to approvals, early stops, compaction, sub-agents and model changes.
- **`clawAI.commandSandbox.allowedHosts` is now enforced** on Linux and macOS. If you use Docker and set it, commands lose the network except the hosts you list.
- **Protected files ask in every mode.** Editor tasks, git hooks, CI files, package scripts and ClawAI's own settings (and the ignore files above) ask even in Autonomous Scoped, and a run in the SDK with no approver can no longer write them. You can add your own files to the list.
- **MCP servers whose sign-in information is incomplete may now be refused** instead of being tried.
- **A hidden or cut-off private key is masked to the end of the text** in logs and output, so more text is hidden than before.
- **Requests to skip a repository's git hooks are refused**, and failed commits, pushes and merges now say why.
- **Wording.** The extension description now reads "You choose how much it may do without asking": in Auto Edit, Autonomous Scoped and reviewed auto mode ClawAI does not ask for every file. The effort setting says what Ultra, the default, really allows: up to 100 model turns and 250 tool calls for one run. A platform you add shows "Added" and "Not signed in yet" until you sign in; "Connected" now means it works.
- **A cloned repository cannot turn things on.** The settings that switch on spending, sending or watching features are read from your user settings only.
- **Privacy.** Zero data retention works only in the editor and now also refuses file and media creation; the command line and the SDK do not have it. Product names in the platform list belong to their owners; ClawAI is not affiliated with or endorsed by them.
- Not built yet or not announced: a desktop-control sandbox is built but switched off for everyone until its security tests have run.
- Tested, 2026-12-23: type check, lint, 14,202 unit tests and 129 integration tests on Windows, the panel in a hidden browser (182 tests), the security scans, and a real VS Code on Linux (extension host lane, and 201 click tests: 198 in one run, the side bar ones after a fix to the test). Not run: a live sign-in from the extension to any platform, real paid models, macOS, and Firefox, Chrome or Edge page tests. The translations were not reviewed by native speakers.

## 1.145.0

- **The licence changed.** ClawAI Coding Agent is free to download, use, change and host, but it may not be sold. The licence is now the Apache License 2.0 with the Commons Clause and a condition that the copyright notice stays visible; it was MIT. Versions 1.144.0 and earlier stay under MIT. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
- **New: the copyright notice is visible.** "© 2026 ClawAI (claw-ai.co). All rights reserved." links to claw-ai.co under the panel header, in App connections, in the phone pairing panel, on the page that ends a browser sign-in, and in every walkthrough step, in all 13 languages. `clawai-headless --help` and `orchestrate --help` end with it, in English. Run output, JSON and JSONL are unchanged.
- LICENSE and NOTICE are both inside the installed extension.
- **Security: 8 advisories in development tools are closed** (`parse5`, `css-what`, `semver` and packages that use them). The packaging tool `@vscode/vsce` moves from 3.9.2 to 4.1.1, which no longer needs most of them. None of them shipped in the extension, and `npm audit` reports 0.
- Tested, 2026-12-22, on Windows: type check, lint, the unit and integration suites (9440 passed, 8 skipped), the webview suite in a hidden browser (180 passed), the build, both help outputs, the package audit, a clean install and a locally built package. Not run: a real editor window, the extension-host and click-through lanes, macOS, GitHub CI. The licence was not reviewed by a lawyer and the translations not by native speakers. Why: [ADR 0013](docs/adr/0013-source-available-licence-and-visible-copyright.md).

## 1.144.0

- The desktop image safety check now looks through every folder of the image, so publishing it no longer stops there.

## 1.143.0

- The desktop image safety check now looks through every folder of the image, so publishing it no longer stops there.

## 1.142.0

- The desktop image safety check now looks through every folder of the image, so publishing it no longer stops there.

## 1.141.0

- The desktop image safety check now looks through every folder of the image, so publishing it no longer stops there.

## 1.140.0

- **Security: a repository's settings can no longer loosen the approval mode. Please update.** A project's `.vscode/settings.json` could set an autonomous mode in a trusted workspace without the enable question. Your mode now comes from the Approval selector (kept on this computer, per workspace) or your user setting; workspace and folder values can only make it stricter. The same files can no longer take you out of your own Plan mode, local-only or privacy routing, or remove your context exclusions.
- **What changes for you:** a mode the old selector wrote into `.vscode/settings.json` now only limits. If you had Auto Edit or Autonomous there, you fall back to your user setting. If it holds you back, a warning names the setting; remove that line. A choice in the selector replaces your user setting for that workspace.
- **Security: hooks are read from your user settings only.** A repository's `clawAI.hooks` ran on every agent event without approval. Project hooks are now ignored.
- **Security: approvals show what will really run.** `workspace.process` shows the program, folder, environment variables with their values, every argument and typed data. The program path must be absolute and the process gets the safe environment list plus what the call declares. An MCP server's card shows where it was declared, the command, folder, arguments and variable names, or its address; if its configuration changes after you approve, it is not used. A process or MCP call too long for the card is refused. Plan mode now refuses a change even when a rule says ask.
- **Security: untrusted workspaces and git.** A repository config could hide a program behind an include, a one-line section or a continuation, and git writes skipped the check. The agent now asks git itself for the effective repository config, checks submodules, and refuses reads and writes when a program is named. This includes the command line and SDK, and needs git 2.26 or newer. Repository hooks still run on a granted headless git write.
- **Security: more passwords are hidden** (`PGPASSWORD`, `MYSQL_PWD`, quoted values with spaces).
- **New, off by default (editor only): read-only SSH (`ssh.read`).** Named looks (uptime, disk, memory, processes, ports, containers, service status and logs) at servers you list in `~/.clawai/ssh-hosts.json` with pinned host keys. Every connection asks.
- **New, off by default (editor only): API contract checks (`workspace.contract`).** Reads an OpenAPI 3 or Postman v2 JSON file and sends GET and HEAD only to the URL given, on hosts you allow. Setting: `clawAI.tools.contractChecksEnabled`.
- **New (editor only): project sub-agent files** `.clawai/agents/<name>.md`. A file can only narrow the task that names it; a broken file blocks that task.
- **New, off by default: "Explain", "Generate tests" and "Document" as CodeLens** above the first line of every file. Setting: `clawAI.codeLensEnabled`. The two code actions dispatch to the same already-contributed commands the right-click menu does.
- Fixed: `workspace.process` `write` and `resize` were rejected by their own argument check.
- Fixed: the panel's goal-mode status message carried a raw spend amount in micro-dollars, which `src/webview/` may never compute or format (F108); the host now formats it before posting.
- Tested, 2026-12-05, on Windows, mocked or on temporary repositories: type check, lint, the unit suite (9230 passed, 5 skipped), the integration suite, the build, the security check, the package and inventory audits, and the Akinator coverage and trace checks. Not run: a real editor window, the extension-host and click-through lanes, a live ClawAI backend or model, a live SSH server, a live API for the contract checks, the Linux gate, macOS, GitHub CI. Real git 2.53 reproduced the config bypasses before the fix. New translations were not reviewed by a native speaker. See [`docs/changes/2026-12-05-feature-backlog-wiring.md`](docs/changes/2026-12-05-feature-backlog-wiring.md) for what from the feature backlog is wired and what is deliberately not.

## 1.139.0

- **Security (command line and SDK with `NODE_USE_ENV_PROXY=1` or `--use-env-proxy`): an address check could be undone. Please update if you use that switch.** Since 1.137.0 the agent guessed from your `NO_PROXY` whether Node would use the proxy. When it guessed wrong, Node connected directly and looked the name up a second time, so a name that changed its answer could reach your own network (DNS rebinding). This affected the dev-server check, MCP servers and their sign-in, and plugin downloads, not `http.request`. Spellings such as a parent domain, a leading dot, a list split by spaces, or switching the proxy off with `--no-use-env-proxy` could cause it.
- Now the agent decides the route itself: through your proxy, or directly to the address it checked. It never leaves that choice to Node.
- **What changes for you under that switch:** `NO_PROXY` is read generously, so more hosts may go directly: a name also covers its subdomains, `.name` and `*.name` cover the name itself, and entries may be split by spaces. If any reading is in doubt (the two spellings of a variable disagree, or the proxy is not an `http://` or `https://` address), the request goes directly. `localhost` and loopback addresses never go to the proxy; before, unless `NO_PROXY` listed it, an MCP server on your own machine had its requests, token included, sent there. CIDR blocks are still not read, as in Node, so those hosts go through the proxy. Two cases that failed before now work (a `NO_PROXY` entry with another port, or `.name:port`).
- When your proxy refuses to open a connection, the message now gives its HTTP status and never the proxy's address.
- A plain http request through the proxy (in practice only the dev-server check) is now forwarded the way Node does it, no longer through a tunnel. The editor's own proxy settings work as before.
- Tested, 2026-11-30: failing tests first, in real Node processes against loopback servers, where the name gives a second address after the check. On the released 1.138.0 code 15 of the new cases failed on Node 22.23.3 and 16 on 26.13.0. With the fix the proxy and pinning tests pass on Linux, in containers without network, on Node 22.13.0, 22.21.0, 22.23.3, 24.4.0, 24.5.0, 24.18.0 and 26.13.0 (cases are skipped only where Node cannot use a proxy or the image has no openssl). On Windows with Node 24.18.0 the whole suite with coverage passes with four test workers (8891 passed, 8 skipped); with the default number one older mailbox test passes its time limit on this PC. Type check, lint, format, build, path scan, inventory, coverage scope, translations, package audit and the security check pass. Not run against a company proxy, with a live MCP server through the command line, or on macOS; the whole suite was not run on Linux before the push.

## 1.138.0

- **The agent's HTTP tool now works behind your proxy.** When the editor's proxy applied (`http.proxy`, your system proxy or `HTTP(S)_PROXY`, with the default `http.proxySupport`), `http.request` **sent your request**, over HTTPS all the way to the server, and then said it had failed ("The peer is not the approved address"). A `POST` could happen and be reported as refused, and so be tried again. This was so from the tool's first version (1.96.0; in the editor since 1.99.0). Now the answer comes back. The host and address checks still run on your computer first, for every redirect too. The proxy looks the name up itself, so the address cannot be pinned there. A local name or private address you allowed also goes to the proxy, unless it is `localhost`, `127.0.0.1`, `::1` or listed in `http.noProxy`.
- **A direct connection that leads anywhere but the checked address is now refused before anything is written** (before, only after). The command line, and `http.proxySupport: on`, connect directly as before.
- **Security:** when a proxy could not be reached, VS Code 1.106.0 put the proxy's user name and password into the error the model read. That part of the message is now hidden. Newer editors hide it themselves.
- Plugin and catalog downloads now request only the https address they parsed and checked. Plain http was already refused on every step; this answers two code-scanning reports on the shared connection code. MCP also refuses plain http to a name that does not resolve, which your configuration could not produce.
- Tested, 2026-11-30, on Windows: failing tests first (9 of 14 new proxy cases and 3 download and MCP cases failed on the old code), against loopback servers with a stand-in for the editor's proxy patch. By hand, under the proxy module of VS Code 1.106.0 in plain Node: 1.96.0, 1.136.0 and 1.137.0 delivered the request and then refused it; with the fix, HTTP and HTTPS work through the proxy, a certificate for another name is refused, and direct requests work as before. The whole suite with coverage passes with four test workers (8802 passed, 5 skipped). With the default number of workers one older mailbox test passes its 30 second limit on this PC, on 1.137.0 too. Type check, lint, format, build, path scan, inventory, coverage scope, translations and package audit pass. Not run in a real editor window, on Linux or macOS before the push, or against a real company proxy. CodeQL was not run on this machine, so whether the two reports close is not yet known.

## 1.137.0

- **Security: the address that is checked is now the address that is contacted.** A web address can point at a harmless computer while it is checked and at your own network a moment later (DNS rebinding). The browsers and the HTTP tool already guarded against this; now the check that waits for a dev server, MCP servers and their sign-in, plugin downloads and plugin git clones do too. Certificates are still checked against the name, and every redirect that is followed is checked again.
- **Remote MCP servers are now checked by address, not only by what is written.** A server whose name resolves to a cloud metadata address is refused, and `http://localhost` must really mean this machine. Your own servers, inside your network too, work as before. A public MCP server can no longer pass as an internal one to send your sign-in inside your network.
- **Behind a proxy** nothing changes in how you connect: the editor's proxy settings still apply, and so does a proxy in your git configuration. The proxy then looks the name up itself, so the address cannot be pinned there; the checks still run first.
- What changes for you: a plugin git clone is refused when your git configuration rewrites it to something other than https, and large-file (LFS) content is not downloaded by a clone without a proxy of your own. `clawAI.allowPrivatePluginSources` works as before.
- Tested, 2026-11-30, on Windows: for each path a failing test first, in which the check is told one address and the connection another, against loopback servers (real git for the clone); the whole unit suite with coverage, type check, lint, format, build, path scan, inventory, coverage scope and package audit. The network tests also ran on Linux with Node 22 and git 2.39 in a container. The editor's proxy behaviour was tried once under the proxy module of VS Code 1.106.0 in plain Node. Not run in a real editor window, on macOS, or against a real company proxy.

## 1.136.0

- **Security: the agent can no longer be steered into your own network or your cloud credentials.** The check that waits for a dev server runs without asking in most modes, and it accepted any address a project listed in `clawAI.browserOrigins`, local and cloud metadata ones included. It now follows the browser's rule. **What changes for you:** a local dev server needs its origin in your **user** settings (`clawAI.browserOrigins`), not only the project's.
- **Security: more addresses count as inside.** Every network guard now uses one list. Before, some reserved IPv4 blocks, many IPv6 forms, names such as `.lan` and several cloud metadata spellings passed one guard or another. Cloud metadata opens for no allow list in the HTTP tool or the browsers. `clawAI.allowPrivatePluginSources` works as before.
- **Security: MCP sign-in.** A public MCP server can no longer name a local or private address as its sign-in or token endpoint (write both endpoints in `oauth` if yours really are inside), a cloud metadata address is refused as a server URL, and closing a session no longer follows redirects.
- `workspace.web` fetch and extract now withhold a page that was redirected to a local or private address.
- Tested, 2026-11-30: failing tests first (213 failed before the fix); unit and integration tests, type check, lint and build on Windows. Not run in a real editor window or a real browser. Known gap: plugin downloads, git clones, the dev server check and MCP requests do not yet connect to the exact address they checked, so a name that changes its answer in between is not caught.

## 1.135.0

- **One meter with the web app.** What you use in the editor or the CLI counts against the same limits as the web chat, and the web app can now tell that you are here. **Show Usage**, the status bar tooltip and the model route panel show the same numbers as the web billing page: tokens today, this week and this month, your connector credit and your free requests. They are refreshed after every run and when you come back to the window. In the CLI: `clawai --usage`.
- **You are shown online while VS Code runs and you are signed in**, focused or not, by one small request every minute (one window sends it for all of them). It has no content: nothing about your project, files or prompts is sent. It stops when you sign out or close VS Code. The CLI sends it only during an interactive run at a terminal; pipes, CI, runners and routines send nothing, and the SDK only with `reportPresence: true`.
- **A run refused for credit now ends.** The server ends it as `run.paused`; no client treated that as an end, and **the editor reopened the closed stream again and again with no pause**, until the window was closed or the run was cancelled. Now it ends with the reason in your language. A stream the server closes cleanly is reopened with a pause and a limit.
- **Limits read as limits.** Every quota, daily message, trial and credit refusal says what ran out, with an **Upgrade plan** or **Add credit** button (a link in the chat participant) that opens the billing page; our own pricing gaps offer no purchase. Before, **the editor showed every platform error code as `([REDACTED])`**, so a credit refusal could not even switch to your fallback model. Account-wide limits no longer try another model, and a sub-agent refused for a limit is not retried.
- **CLI sign-in:** it signs in once (continuations and orchestrated agents share it), labels the password step `CLI`, and **ends that session** as soon as it has its own, so no web session is left behind. A shared `CLAW_REFRESH_TOKEN` is no longer replayed by a continuation. New in the SDK result: `limitCode`. A headless result now always names the server's code.
- After the server ends a run, a late tool result is refused (`RUN_TERMINAL`): the editor and CLI now report the real reason from the stream instead of that refusal. An older server that refuses a retried start now ends with a clear `START_REPLAY_CONFLICT` message.
- Tested, 2026-11-30: failing tests first for each change; all unit tests with coverage, type check and lint; the built CLI against a local ClawAI server with the new limits (88 of 88 shared-meter checks: tokens, every limit, one usage row per call, shown online as CLI). Not run in a real editor window.

## 1.134.0

- **Security (Windows): a project folder could run its own program on your computer. Please update.** Windows looks for a program in the working folder before the PATH, and the agent starts tools with your project as that folder. A repository carrying its own `git.exe` had it run, with your rights, as soon as the agent asked git anything, even a read such as `git status`. The same held for `gh`, `taskkill`, `.cmd` tools such as `npx` (an MCP server started by name), and for a task in a `cmd.exe` shell. On any system, a PATH holding `.`, an empty entry (a trailing `:` is common on Linux) or another relative folder let the project supply programs too.
- Now the extension, the command line and the SDK turn that lookup off before anything else runs (`NoDefaultCurrentDirectoryInExePath`, also passed to the programs they start, including VS Code tasks), give the programs they start a PATH with absolute folders only, look programs up only there, and give the Windows `.cmd` launcher full paths only.
- What changes for you: a project script must be written with its folder (`.\gradlew`, not `gradlew`), as PowerShell already requires; a relative PATH entry you added on purpose no longer reaches the agent's programs. In VS Code other extensions run in the same process as ours, so programs they start no longer search the working folder either.
- An MCP server whose command is not on PATH now fails with "was not found on PATH".
- Tested, 2026-11-29, on Windows: with harmless copies as the planted programs, the released 1.133.0 SDK ran the project's `git.exe` and the old launcher ran a planted `npm.cmd`; after the change the rebuilt SDK ran the real git. New tests cover direct launches, the launcher, a `.cmd` shim that calls `node`, a name that exists only in the project, and the startup order in all three bundles; all unit tests, type check, lint, and the full Linux gate and GitHub CI run before and after the push. The editor shares this code but was not run in a real editor window.

## 1.133.0

- **Security: text from a file, a web page or a repository can no longer freeze the editor.** 22 places took time that grew with the square of the text length: secret hiding (it runs on every tool result), the commit secret scan, reading `.git/config`, remote listings, notebooks, project knowledge, host names, prompts and path handling. At 200,000 characters some took 7 to 35 seconds with the whole editor stuck; each now takes milliseconds.
- **Security: a wildcard rule in a project's policy file could hang the editor for hours.** A few `*` in a rule, matched against a few hundred characters, never finished. Policy, hook, MCP and trust rules, write scopes and the file tool's patterns now use a matcher whose time grows only with the text. 140,000 random cases give the same answers as before.
- **Security: a search pattern written by the model can no longer hang the editor or the CLI.** Searching a file now stops after 2 seconds with a message to simplify the pattern.
- Secret hiding finds the same secrets. One change: any `user:password@` after `://` is now hidden, even without a normal scheme name before it.
- For developers: nine more security lint rules are on; rule numbers 7 and 14 are no longer doubled (the inventory rule is 21, the main-branch gate 22); stale testing and security notes are corrected.
- Tested, 2026-11-29: a probe timed every pattern in the source on long hostile text (21 were slow; one stays, on input capped at 1,024 characters); the new speed tests failed on the old code (7 to 35 seconds each) and pass now; the wildcard shapes were confirmed to run past 8 seconds before the change; all unit tests, type check, lint, and the full Linux gate and GitHub CI run before and after the push. Not run in a real editor window.

## 1.132.0

No change for users; for developers.

- **The click-through tests (real VS Code) now run without any window on your desktop:** `npm run test:vscode:container` runs them in Linux on a virtual display. Before, they had no hidden way to run, and CI never ran them. Inside the container only, the editor starts without its sandbox (a container has no user namespaces, as in `@vscode/test-electron`), and its WSL install question is answered in advance.
- Running them found stale checks, now fixed: the default connection is ClawAI Cloud since 1.118.0, there are ten views (Plugins was added), most views start collapsed so each is opened to be read, and the setup view is waited for by name. Timing weaknesses are fixed too: a step clicked the open sidebar icon again and closed it, the command palette was read after a fixed pause, and a side bar move or a key press lost to a late keyboard grab is now retried within a time limit. The live session test is now reported as skipped without `CLAW_LIVE_PASSWORD` instead of failing the whole lane. No product bug was found.
- Tested, 2026-11-29, in the container: two full runs in a row each passed 119 of 120 tests, with the live session test skipped (no password); all unit tests, type check, lint, and the full Linux gate and GitHub CI run before and after the push. CI still does not run this lane.

## 1.131.0

- **The command-line agent can now see why a GitHub build failed.** With `--pull-requests`, `workspace.pr` adds `runs` (the 20 latest GitHub Actions runs, for a branch or an exact full commit id), `jobs` (one run, with the names of the steps that failed) and `logs` (the last 12,000 characters of the failed steps' logs). They are reads: they need only the `http` grant, like viewing a pull request, so they also run in plan mode.
- Safety: text from GitHub is marked as data and has hidden characters removed; logs have secrets and colour codes removed; only the repository of your workspace is read; a branch or commit that could be read as another `gh` option is refused before anything runs. **A run cannot be re-run, cancelled or deleted:** a re-run can repeat a deployment, and an approval would show only a number.
- The tool description grew by about 200 characters, sent on each message while `--pull-requests` is on. The editor's pull request tool is unchanged.
- Tested, 2026-11-29: the new tests failed before the change and pass after; a real read-only check against this repository listed 20 runs, found the failed 1.128.0 build, named its failed step and returned the log containing the failing test; all unit tests, type check, lint, and the full Linux gate and GitHub CI run before and after the push.

## 1.130.0

- **The command-line agent can test your page as a phone, tablet or desktop.** `browser.page open` takes an optional `device`: a screen (`phone-s` 320x568, `phone` 390x844, `phone-l` 430x932, `tablet` 768x1024, `laptop` 1280x720, `desktop` 1440x900, `desktop-l` 1920x1080), `landscape`, `zoom` 1 to 4 (2 = 200%), `scheme` dark or light, and `locale` (for example `ar`, for apps that switch to right-to-left by language). Phones and tablets get touch and dense pixels. Changing the device restarts the page but keeps its cookies and local storage, and does not reset the run limits. This is emulation in Chromium, not a real device. The editor's browser tool is unchanged.
- The tool description stays within its old size limit, so it costs no more per message than before.
- Also in this release, for developers: rule 20 (a repository setting must never widen what the agent may reach) in `docs/RULES.md`, the matching step in `skills/secure-every-change/SKILL.md`, and a real headless-browser check that a page's WebSocket cannot reach an unlisted local port (`tests/integration/playwright-browser-driver-real.test.ts`).
- Tested, 2026-11-29: the new tests failed before the change; on headless Chromium a page reported the chosen width, pixel density, touch, colour scheme and language, kept its local storage across a device change, and the address check still held; all unit tests, type check, lint, and the full Linux gate and GitHub CI run before and after the push.

## 1.129.0

1.128.0 was not published: one test failed on GitHub. Its changes are in this release, with the fixes an automated security review asked for.

- **Security: the editor's agent browser can no longer reach your computer or local network on its own.** Before, only the address the agent asked for was checked: a redirect, a clicked link, a page's own request or a WebSocket could reach local services, your network or a cloud metadata service, and the agent could read the answer. Every connection now goes through the same guard as the command-line browser. Private and local addresses open only for the backend, the frontend, the `clawAI.browserOrigins` entries in your **user** settings, or a local address you approve. **If your app calls a second local port (for example an API), add that origin to your user settings, or approve a navigation to it.** A refusal is listed in the browser's network log with this hint.
- **Security: link-local, cloud metadata and reserved addresses never open,** even when a host is allowed (editor and command-line browser).
- **Security: a project's settings can no longer open your private network.** A local address listed only in a workspace now asks you once per browser session, and a public name listed there is never allowed to point inside. In a workspace you have not trusted, the value is ignored. Your user entries now count even when a workspace sets its own list.
- **Security: an IPv6 allow entry means one address and one port.** Before, `[fd00::1]:80` written without brackets also matched the different address `fd00::1:80`. For `--browser-allow-host`, write an IPv6 address with a port as `[address]:port`.
- Fixed a test that could look for the watch log file before it existed (it failed the 1.128.0 build; reproduced by delaying the file, then fixed).
- Known limit: the editor's agent browser connects directly and does not use a company HTTP proxy.
- For developers: the real-browser test now runs headless, so it opens no window; the local secret scan reads only files git could commit.
- Tested, 2026-11-29: the new tests failed before the fix and pass after; a real headless Chromium run refused a redirect and a page request to an unlisted local port (the target got no request) and loaded it once allowed; all unit tests, type check, lint, and the full Linux gate and GitHub CI run before and after the push. The panel's visible browser was not opened by hand.

## 1.127.0

- **A model provider that is briefly down no longer ends your run at once.** The editor waits 15 seconds, then 60, and continues the task on the same model, telling it to check what is already done. It switches to your fallback models first, and retries only the last one. Stop works during the wait. Spent credit, plan limits, a spent run budget and unknown errors are not retried. A retry is a new model request and uses your allowance. The command-line agent and SDK are unchanged.
- **A stuck read can no longer use up the whole run.** Reading files, code intelligence, project knowledge and scan imports are stopped after 5 minutes; the model is told and the run goes on. Time spent waiting for your approval does not count. Commands, changes and tools that wait on purpose are not limited this way.
- **Fixed: the panel now says why it switched models.** Spent credit and plan limits were shown as "rate limited".
- Tested, 2026-11-29: the new tests failed before each change and pass after; all unit tests, type check, lint, and the full Linux gate and GitHub CI run before and after the push. Not run against a live server or in a real editor.

## 1.126.0

- **Fixed: you can steer a running task more than once.** The server accepts only the next message number, but the editor sent the same number every time, so a second message during one run was refused. Messages are now numbered and sent in order.
- Still open: in a run resumed after a restart, the first new message can be refused if the run was already steered before the restart.
- Tested, 2026-11-29: a test that follows the server's rule failed 3 of 5 before the fix and passes after; type check, lint, and the full Linux gate and GitHub CI run before and after the push. Not run against a live server.

## 1.125.0

- **Fixed: a run resumed after a restart now continues.** Before, its next step failed with "must begin with run.created at sequence 0", and cancelling it never reached the server.
- A resumed run applies your before-tool hooks, like any other run, and never runs a tool call it had already recorded.
- Not proven without a live server: restarting between a tool call and its result (expected to wait until the idle timeout).
- Tested, 2026-11-29: the new tests failed before the fix and pass after; type check, lint, and the full Linux gate and GitHub CI run before and after the push. Not run in a real editor.

## 1.124.0

- **Hidden text in web, issue and pull request content is removed before the model reads it.** Invisible characters (including Unicode "tag" text), and HTML comments in pull request descriptions, are replaced with a visible marker, and the result says the content must be treated as data, never as instructions. Covers the web, browser, pull request, HTTP and MCP tools, in the editor and the SDK. Your files, git and command output are never changed. Limits: [SECURITY](docs/SECURITY.md#hidden-text-in-external-content).
- **The agent changes approach instead of looping.** When different calls keep failing for the same reason, it is told to change strategy, and only much later is the run stopped as stuck. A sub-agent now waits before retrying, and a tool you deny inside a sub-agent is no longer retried.
- **Your approval answers are recorded** in the encrypted run journal: what was asked, your answer and when. The record never grants anything. Version 1.123.0 and older cannot read a run record that holds it; one unreadable record no longer hides the rest of your run list.
- Internal: the run-state table now checks real events in shadow mode (log only). A failed Release can be re-run for the same commit. Check list for retiring the old chat engine: `docs/plans/2026-11-29-legacy-chat-retirement-checklist.md`.
- Known, not fixed yet: a run recovered after a restart fails on its next tool call.
- Tested, 2026-11-29: unit and integration tests, type check and lint on Windows; the Linux gate and GitHub CI run before and after the push.

## 1.123.0

- The first published release with everything listed under 1.122.0 below. 1.122.0 never reached the Marketplace: three commits were pushed together, and CI's version check compares the last commit with its parent.
- `npm run ship` now makes that comparison itself and stops before the push (`docs/CI_FAILURES.md`, row 18).

## 1.122.0

- **The editor test lanes no longer open windows on your desktop.** On Windows and macOS, `test:host`, `test:host:installed` and `test:vscode` now refuse to start: a new window takes focus and minimizes a full-screen game (it did, 2026-11-28, while this release was tested). They still run in CI, and `npm run test:host:container` runs the extension-host lane in Linux on a virtual display. A retried editor run now gets a fresh workspace, so it can no longer hide the first error. Rule 19 in `docs/RULES.md`.
- **VS Code 1.106 or newer is now required.** `engines.vscode` goes from `^1.98.0` to `^1.106.0` and `@types/vscode` is locked at 1.106.0, the floor, so an API newer than the floor does not compile (before, it was locked at 1.125.0). Owner decision, 2026-11-28.
  - Why: VS Code 1.106 added the `secondarySidebar` views-container contribution point (parity row F067). At 1.98 an extension could not declare a place in the Secondary Side Bar, so the chat could only be sent there through VS Code's generic Move View picker.
  - Who is affected: anyone on VS Code 1.98 to 1.105, or on an editor fork with an older engine. They stop receiving updates and stay on 1.121.0 (update VS Code to get new releases). The owner accepted that cost. How many installs this is: _Unknown - ask the owner and record the answer._
  - `npm run package:audit` now fails when `engines.vscode` and `@types/vscode` differ, or when a `secondarySidebar` container is declared below 1.106.
- **The chat can live in the Secondary Side Bar.** A new empty container `clawAISecondary` is declared under `viewsContainers.secondarySidebar`, so today's placement (chat in the ClawAI Activity Bar container) stays the default and moving is the user's choice. `ClawAI: Move Chat to Secondary Side Bar` now moves the chat view straight into it (before: it opened VS Code's Move View picker and you had to choose "New Secondary Side Bar Entry"). The new `ClawAI: Move Chat to Primary Side Bar` (70 commands, was 69) moves it back.
  - VS Code keeps a moved view's position itself (checked across a window reload), so the extension stores no placement. Chats opened as editor tabs still reopen in the last-used column.
  - `vscode.moveViews` is a workbench command, not extension API. If VS Code ever rejects it, the command falls back to the old picker.
  - Translated in all 12 languages (`command.moveChatToPrimarySideBar`).
- **Desktop computer use (F030) is designed, not built.** [ADR 0010](docs/adr/0010-desktop-computer-use.md) (accepted, owner, 2026-11-28) and the [design and threat model](docs/plans/2026-11-28-desktop-computer-use.md): one opt-in, approval-gated tool in a dedicated container, never on your own desktop. Documentation only; no behaviour changes and the extension still has no OS-level input tool.
- The extension-host lane can run on any VS Code version: `CLAW_TEST_VSCODE_VERSION=1.106.0 npm run test:host` (default: the newest stable).
- Tested, 2026-11-28 on Windows:
  - Unit: the new and changed files, then the whole unit and integration suite, 643 files, 7,691 passed, 4 skipped. Two earlier full runs had 5-second timeouts under load (the second in a git stash test); the two git tool files passed alone (48 of 48) and the third full run was green.
  - Extension host on VS Code 1.106.0: passed; every contributed command that lane runs, both move commands included, reported `ok`.
  - Real editor, packaged VSIX, new `tests/vscode-e2e/side-bar-placement.e2e.ts`, on VS Code 1.106.0 and 1.148.0, 4 of 4 twice on each: the chat starts in the Primary Side Bar, moves into the Secondary Side Bar, stays there after a window reload, and moves back. The other real-editor specs were not run.
  - Extension host on VS Code 1.106.0 in the Linux container (`test:host:container`, no window): 67 commands passed, 3 skipped, 0 failed, and every real-tool check passed.
  - Security pass: the only arguments given to `vscode.moveViews` are fixed ids; nothing from the backend, a file or the model reaches it, and no dependency was added. `npm run security:check`: npm audit and the three GitHub alert checks passed; the local gitleaks step failed on git-ignored folders on this machine (downloaded VS Code builds and lab profiles), and a gitleaks run over only the tracked and non-ignored files found no leaks.

## 1.121.0

- A run that is blocked (a tool the policy denies) now stops in the editor at once and shows why. Before, the editor kept waiting for the stream and ended about 20 minutes later with "The run stopped responding". The editor, the reducer and headless mode now read one list of events that end a run.
- Internal: a tested state table for a run's twelve states (not connected to anything yet), the end rules and idle window locked by tests, and a stale comment fixed in the repeated-call guard (the window is 40 calls, not a dozen).

## 1.120.0

- Security: the vendored Akinator operations extractor named a repository's hosting provider by substring (`"github" in host`), so `evilgithub.com` read as GitHub. It now matches by domain or subdomain only (code scanning `py/incomplete-url-substring-sanitization`). It labels documentation only; no access decision used it. The `--shell-deny` regex alert is dismissed as by design: operator-supplied, length-capped, time-limited.

## 1.119.0

- The SDK and the `clawai` CLI now default to ClawAI Cloud (`https://claw-ai.co/api/v1`), like the editor since 1.118.0 (owner decision 2026-11-28). Pass `--backend-url` or `CLAW_BACKEND_URL` for a local stack. The live test lanes keep their own local default.
- The repository history was rewritten once more on 2026-11-28 to remove a retired default password from old live-test docs and helpers; the code stopped carrying it in 1.117.0.

## 1.118.0

- **New installs connect to ClawAI Cloud by default.** Owner decision 2026-11-28: the install page promised the hosted platform, and a new user should not land on a developer URL. Before: `clawAI.backendEnvironment` and `clawAI.frontendEnvironment` defaulted to `LOCAL` (`https://claw.local`). After: both default to `CLOUD` (`https://claw-ai.co`); developers switch to Local in settings or on the connection screen.
- **Existing installs stay where they were.** A one-time migration on activation pins an install to `LOCAL` (written explicitly, globally) when it never set the environment but has a stored local session or a legacy `clawAI.backendUrl` equal to the local URL. A setting the user chose, either value, is never touched; the migration records `clawAI.connectionDefault.migrated.v1` and never runs again. A signed-out install with no stored local session starts on Cloud.

## 1.117.0

- **The repository now documents itself for every reader.** A living wiki in `docs/wiki/` (25 categories) is mirrored to the GitHub wiki on every push by a new Publish wiki workflow. Thirty-eight feature pages in `docs/wiki/features/` give each area its business why, product why, how it works, decisions, dated history, tests and evidence, gaps and open questions; there is also a full history timeline, a glossary of 116 terms, a risk register, a decision log and an onboarding path.
- **Akinator is vendored and always on** (`skills/akinator/`, ADR 0009, rules 17 and 18): every change, by any agent or tool, updates the docs, wiki, skills, rules, `context/` and `memory/` in the same commit. Routers for Claude Code, Codex, Gemini, Cursor and Copilot point at the same knowledge.
- **Security on every change** (rule 14b, `skills/secure-every-change/SKILL.md`): `npm run security:check`, a pre-push hook (npm audit over every dependency, gitleaks), and a Security scan workflow (gitleaks, npm audit, OSV-Scanner). Two code-scanning findings fixed: operator `--shell-deny` patterns are capped at 256 characters, and the Release workflow only runs for this repository's own pushes. `ovsx` is pinned. The live-test docs and helpers no longer carry a default password.
- Documentation repairs: duplicated pages, wrong coverage and attachment limits, the Cloud server note, the always-allow storage, missing API routes, and hooks in fresh worktrees. No change to the extension's behaviour beyond the shell-deny length cap.

## 1.116.0

- Security follow-up to 1.115.0: eight more test files and one code comment still held short fake key-shaped values; they are now built at run time too, so the history rewrite leaves today's files unchanged.
- All 23 open dependency advisories are fixed (development tools only; none ships in the extension): vitest and its coverage plugin 5.1.2, typescript-eslint 8.74, eslint-plugin-import-x 4.18, the rest through `npm audit fix`, and `@vscode/vsce` pinned to patched `glob` and `minimatch` through `overrides`. `npm audit` reports 0 vulnerabilities.
- The newer lint rules found 38 real issues, now fixed with no behaviour change: zod `error` instead of the deprecated `message`, DNS `order: 'verbatim'`, real `vscode.Disposable` objects instead of look-alike objects, a real `ViewColumn` value for the panel placement, and Playwright waits that actually wait. Import order follows eslint-plugin-import-x 4.18.

## 1.115.0

- Security: GitHub flagged a fake test value as an "OpenAI API key". It was never a real key: a scan of every commit found only fake values in tests. Tests now build fake secrets at run time, so no secret-shaped text is stored anywhere. A new Secret scan workflow runs gitleaks on every push and pull request and over the whole history weekly; the pre-commit hook runs it too when gitleaks is installed. No behaviour change in the extension.

## 1.114.0

- The panel's agent now reads audio and video in your project (mp3, m4a, wav, ogg, flac, aac, webm, mp4, mov, mkv) as a transcript, the way headless and SDK runs already did. Before, the editor answered "no tool turns audio into text". It is the same billed `POST /files/transcribe-text`; the result says "billed to your credit", and files over 15 MB are refused before any call. The `workspace.files` description now tells the model that a read returns a transcript, so it no longer refuses before trying. Live proof: in a real VS Code against a local backend, Gemini 2.5 Flash read a WAV and an MP4 and quoted the spoken sentence from each.
- A busy backend (HTTP 429 `TRANSCRIBE_READ_BUSY`, answered before any billing) is now waited out: up to 2 more tries, 3 seconds apart, then a message that says nothing was billed. Every other failure is still never retried, because it may follow a billed call. Applies to the editor, the SDK and the CLI.

## 1.112.0

- Formatting and wording fixes to the 1.111.0 documentation; no behaviour change beyond 1.111.0. The audio and video reader now never retries its billed POST (a repeated request could bill twice), and the SDK declaration emit stays free of host code.

## 1.111.0

- The SDK and CLI `workspace.file read` now transcribes audio and video (mp3, m4a, wav, ogg, flac, aac, webm, mp4, mov, mkv) through your ClawAI backend's `POST /files/transcribe-text`. This is a billed call: the result says "billed to your credit", and a 402 (not enough credit) stops with a clear message that says nothing was billed. It is never retried on purpose, because a re-sent POST could bill twice. The extension refuses files over 15 MB before any call; the backend has its own limits (audio 12 MB, video up to the shorter of your plan limit and 30 minutes). Only the transcript comes back, not the picture. Code: `src/sdk/media-transcribe-http.ts`, `file-tools-media.ts`, `src/core/document-read-format*.ts`. Live proof pending: tested with a fake backend, not yet run against a live one.
- The model picker marks each model with a cost band (`$` to `$$$$`, `0` for free) and dims models outside your free allowance, from `POST /chat-messages/model-access`. It is a hint only: a dimmed model is still selectable, the send path stays the gate, and an older backend or a failed call shows no marks (it fails open). Code: `src/backend/model-access-client.ts`.

- Cache write tokens (F093) are now shown: in the panel token tooltip, in the usage dialog (a "Cache write" column) and in Runtime V2 usage events (`cacheWriteTokens`). Tested with fixtures; not yet seen against a backend with the per-model cache switch ON.
- A plan or credit limit now reads as a plan limit, not "rate limited", in the panel too, through a new `plan` fallback reason.
- The "run stopped responding" message is translated in all 12 locales (the first, English, line is unchanged).
- SDK and CLI: a new opt-in `workspace.pr` tool (switch `pullRequests: true`, CLI `--pull-requests`) can view a pull request, review it and merge it through `gh`. Review and merge always ask first; merge refuses a draft, a conflict or failing checks and never uses `--admin`, `--auto` or `--delete-branch`. Tested with a fake `gh` only, never against a real GitHub pull request.
- `git stash push` in the SDK and CLI now includes untracked files and never drops anything. GET requests to the backend now retry by default, bounded to 3 attempts in 20 seconds. Tests were added for stream-idle recovery.

## 1.110.0

- A plan or credit limit (the daily chat limit, other plan limits, `RUNTIME_QUOTA_EXCEEDED`, credit used up) now stops on the first attempt with a message that says what happened and what helps, instead of "rate limited, choose another model" after 4 retries. A true model rate limit behaves as before. Model fallback no longer switches model on a plan limit (another model would hit the same limit) but still does when credit is used up. The headless token session now keeps the error code; it dropped it before, so the code never reached the retry logic. The message is English only; the VS Code panel is unchanged for this. Code: `src/core/retry-classifier.ts`, `src/headless/retry-policy.ts`, `token-session.ts`, `runtime-limit-reached-error.ts`.
- The extension now reads the cache write token count (`cacheCreationPromptTokens`) next to the cached read count from the usage event, and carries it in the token receipt and the session usage ledger. The field is optional, so an older backend still parses. Not done: it is not shown in the panel tooltip or the usage dialog yet, and Runtime V2 usage events do not carry it.

## 1.109.0

- The SDK and CLI `workspace.file read` can now read PDF, DOCX, XLSX, PPTX and RTF files through your ClawAI backend's extractor, the way the panel already did. It uses the same bearer pattern as web research. The path is checked to be inside the workspace and the file to be within 5 MB before any call is made. A PDF page range is given with `startLine` and `endLine`. A clear error says so when the backend is too old, unreachable, or not configured.
- Reading an image, audio or video file in the SDK now says what the file is instead of showing it as binary.
- In the panel, reading a png, jpeg or webp file now tells the model to call `vision.describe`; the read itself never calls a billed model. Reading a gif, bmp, ico, tif, heic or avif file, or an audio or video file, gives a precise message for that type.
- Backend fixes shipped in the ClawAI monorepo alongside this release: a DOCX upload is now bounded.

## 1.108.0

- The panel's agent can now read Word, Excel, PowerPoint and RTF files that are in your project, the way it already read PDFs. The text is extracted by your ClawAI backend and kept nowhere; each file comes back as one page (a workbook as one block per sheet, a deck as one block per slide with speaker notes). Reading an image, audio or video file now says what it is and asks you to attach it, instead of "not UTF-8 text". Needs the matching backend release: an older backend refuses these formats with a clear message. Proven against a real DOCX, XLSX, PPTX and RTF through the running stack. Not done: the SDK and CLI still show a binary file as "contents not shown"; audio and video are not transcribed.

## 1.107.0

- A pull request merge is now bound to the exact commit you approved. The approval shows the head commit, the checks are read against that same commit (a head that moves while they are read is refused before you are asked), and the merge passes `--match-head-commit`, so a push made after you approved makes GitHub refuse the merge instead of merging code nobody saw. Found by the automated security review of 1.106.0.

## 1.106.0

- The SDK and CLI `workspace.git` tool can now `merge` and `rebase` a local branch, `stash` (push, pop, list) and `tag`. Each is a `git-write` operation. A merge or rebase conflict is reported and aborted so the tree stays clean; a rebase never autostashes and is never interactive; a stash pop needs a clean tree and is reverted if it conflicts; a tag is annotated and local, never replaced, deleted or pushed. Testing found that `git stash --include-untracked` leaves the files in place under the literal pathspecs every call here runs with, so untracked files are not stashed. The tool definition grew by about 200 characters; the size budgets say so.
- The panel's `workspace.pull-request` tool can now `view` a pull request (details, files, comments, reviews, optional bounded diff; other people's text is marked as data), `review` it (comment, approve or request changes) and `merge` it. A review and a merge each show their exact words for a second approval after the policy's own. A merge needs a named method (squash, merge or rebase), and is refused for a draft, a conflict, requested changes, or checks that are failing or still running; it never uses `--admin`, `--auto` or branch deletion.
- Known gaps: the SDK and CLI have no pull request tool (the panel only); pull request review and merge were proven against a fake `gh` and in the real extension host for reachability only, not against a live GitHub pull request.

## 1.105.0

- The panel's agent can now search the project's own rules, skills and docs. It gets the same read-only `knowledge.context` tool the command line has: `task` names the rule files that govern a piece of work (including a nested `CLAUDE.md` in the folder the task mentions), `search` ranks sections, `read` and `index` open and list files. Results are marked as untrusted repository text and never widen what a run may do. Proven in a real VS Code extension host: the root file is read, a nested `CLAUDE.md` is found, and a path outside the workspace is refused.

## 1.104.0

- The panel's agent now starts a run knowing the project's rules. A short summary of the workspace's `CLAUDE.md` or `AGENTS.md` (title, sections, the rules under "never", "must" and "prohibition" headings, at most 3,000 characters) goes in front of the request, with a pointer to read the full file with the file tool. Quoted as untrusted repository text; it grants nothing. On by default; `clawAI.loadKnowledge` turns it off. The SDK and CLI already had this as `--load-knowledge`.

## 1.103.0

- A fallback model now takes over when the chosen model's provider is busy or down, or no longer offers it, not only on a 429 or spent credit. Found by running the CLI live against a busy Gemini model: it exited 1 without switching.
- A fallback start no longer fails with HTTP 409 "admission conflicts with an earlier request". Every start now carries its own request id as well as its own idempotency key. Also found live: the switch announced itself, then the new run was refused.

## 1.102.0

- Runs in the panel are harder to break. A run that repeats the same workspace call is refused on the 3rd try and stopped on the 8th (polling tools such as process watch, agent team and browser are never counted). A run whose stream stays connected but sends no real event for 10 minutes re-attaches once, then ends as failed with "The run stopped responding" instead of hanging. Starting a run, posting a tool result and reading the protocol now retry on 429, 502/503/504 and dropped connections, with `Retry-After` honoured; a run start is retried only when the server cannot have admitted it, so a lost reply never starts a second run.
- Context compaction no longer blocks the editor. With `clawAI.autoCompact` set to `prompt`, the chat shows an inline card ("Context nearly full", Summarize and continue / Not now) for the conversation it belongs to. The dialog stays for the explicit compact command and when no panel is open.
- Known gaps: the "run was stopped" repeat message is English only; GET retries are opt-in per call; the SDK's "reading too long" nudge is not in the panel yet.

## 1.101.0

- A model refused because credit is spent now hands over to the next model in `clawAI.fallbackModels` (CLI: `--fallback-model`), like a 429. It reacts only to the platform's credit codes (`PAYG_CREDIT_EXHAUSTED`, `PAYG_FREE_ALLOWANCE_EXHAUSTED`, `PAYG_MODEL_NOT_IN_FREE_ALLOWANCE`, `PAYG_PROMPT_TOO_EXPENSIVE`), never to text that merely mentions them. The panel says "Credit used up on A, continuing on B" in 12 languages. With no fallback configured the original error is still shown. The fallback list is yours, so choose models you are happy to be billed for.

## 1.100.0

- Rate limits no longer stall or sink a run. A model that answers 429 is retried 4 times, then the run switches to the next model in `clawAI.fallbackModels` (CLI: `--fallback-model`, env `CLAW_FALLBACK_MODELS`), at the start or in the middle of the run, and the panel says "Switched model". Each model is tried once; with no fallback the run ends with a clear "rate limited" message instead of waiting.

## 1.99.0

- Safer by design: everything that can reach a website, run a script or start another agent is now asked about in every approval mode. The browser can no longer be tricked into reaching private addresses through WebSockets or look-alike names, a stuck page can no longer freeze the agent, and password fields are hidden from page snapshots.
- Sub-agents and long commands are safer too: a sub-agent cannot spend its parent's budget twice or reach outside its folders, and a script screen, process watcher and code checker were hardened after about 300 attack rounds.
- A plan-file runner: `clawai orchestrate --plan plan.json` runs several agents in stages, each limited to its own folders and checks, and writes a report.
- Cheaper to run: the tools' descriptions are about a quarter smaller, `--tools-profile` picks a small set of tools, and `--defer-tools` loads a tool's full description only when the agent asks for it.
- In VS Code you can now allow the agent to call websites you list and, if you choose, to run scripts you approve one by one (settings `clawAI.tools.httpAllowHosts` and `clawAI.tools.shellEnabled`, both off by default).
- A commit that a hook refuses is now reported clearly as not done, and colour codes no longer clutter git output.

## 1.98.0

- Long agent runs no longer stop after about 15 minutes: the agent renews its sign-in during the run and picks its event stream up where it left off. Callers with their own token can pass a refresh token too.
- A complete, generated list of every tool the agent can use (`docs/TOOLS.md`), a short FAQ, and step-by-step guides for letting the agent plan, test a page or an API, run long commands and work in parallel. The README has a new "Let the agent test and ship for you" section; everything risky stays off until you turn it on.
- A smaller, faster install: the web-request tool now loads only when it is used, stray files can no longer end up in the package, and the public types for the new options are complete.

## 1.97.0

- Added the plan for making the agent able to deliver a whole feature on its own (browser testing, API testing, background processes, task plans, sub-agents and more), with what shipped in 1.96.0 and what is still open.

## 1.96.0

The agent can now do much more of a real engineering job on its own. Every new tool below is **off by default** and needs an explicit flag, so a run that does not ask for them sees exactly the tools it saw before. They work in the command line (`clawai`) and the host-free SDK; the editor panel is unchanged except where noted.

- **Browser** (`--allow-tools browser`): the agent can open a page in a hidden browser, read it, click, type, take a screenshot and read console and network errors, to check the app it just built. Private and local addresses stay blocked unless you name them with `--browser-allow-host`.
- **HTTP requests** (`--http-allow-host`, `--allow-tools http,http-write`): the agent can call your project's own API to test it. It can only reach hosts you list, and a request that changes data (`POST`, `PUT`, `PATCH`, `DELETE`) is asked about first in every permission mode.
- **Task plan** (`--task-plan`, `--plan-file`, `--require-plan`): the agent keeps a step plan, and a step with a check can only be marked done when its check passes, so it cannot declare success early.
- **Background processes** (`process.watch`, part of the `command` grant): start a dev server or a watch-mode test, wait for a line of output, read what it printed since, and stop it. Everything is stopped when the run ends.
- **Gate runner** (`code.gates`, part of the `command` grant): find and run the project's lint, typecheck, test and build, and get a short structured result instead of a page of logs. `--done-check-gates lint,typecheck,test` makes those gates the done check.
- **Shell** (`--allow-tools shell` and `--allow-shell`, both needed): a real shell for pipes and `&&`. Every script is shown to you for approval first, and a safety screen refuses the dangerous ones.
- **Repository knowledge** (`--load-knowledge`): the agent reads your project's instruction files (such as `CLAUDE.md`, `AGENTS.md`, rules and skills) on a new task and can search them.
- **Pictures** (`--image`, `--vision`): the agent can look at a screenshot or an image in your workspace.
- **Helper agents** (`--allow-tools agents`, `--max-agents`): the agent can start sub-agents on parts of a big job. A helper can never hold more permissions than the agent that started it.
- **Runner and panel**: a routine can hand the runner secrets that only commands see and never the model, the runner reports its version and platform, and attaching to a runner session continues where it left off. A message sent while a run waits for your approval now says so, with a button to the approval, and the secondary side-bar sections start collapsed so the chat keeps the space.
- Safety: choosing a permission mode never switches a new tool on by itself, and plan mode removes all of them.

## 1.95.0

- Creating a folder with the agent now works. Every folder request used to fail with "VS Code rejected the file transaction", even when the folder was created.
- The agent is more forgiving about how a model words a file request: folders can be requested with plain arguments, a new file no longer needs an empty "previous version" field, and a short change label is accepted. Safety checks that protect your existing files are unchanged.
- Asking the agent to look in a folder that does not exist yet now answers "it does not exist yet" instead of showing a technical error with your computer's full path.
- Fewer false warnings: a model that can run tools is no longer marked "cannot call tools" because one list of models forgot to say so, and the Ollama and llama.cpp warnings are hidden when you have not set those up.
- If ClawAI is restarting and the server answers with a "Bad Gateway" page, you now see one plain sentence instead of a block of web page code.

## 1.93.0

- Maintenance release: the automated checks on GitHub no longer fail when the VS Code test window occasionally does not come up. The extension-host test lane now retries once before reporting a failure. Nothing changes in the extension itself.

## 1.92.0

Security hardening and a better command line. Commands the agent runs are still not sandboxed: a command can read or write anywhere you can. These changes make the built-in tools and the checks around commands much harder to get around.

- A folder you limit the agent to (write scope) now also covers `.git`, Windows alternate data streams (`file.txt::$DATA`) and renames of whole folders, so a limited agent can no longer plant a git hook or edit a protected file through an alias.
- After a command or a git action, the agent now checks for new files in `.git` (hooks and config) and directly beside your workspace, and removes them. It cannot see a write into a deeper folder or to another drive.
- Windows `npm` and `npx` argument quoting is fixed: arguments that could be read as extra commands (`"`, `&`, `|`, `<`, `>`, `^`) are refused.
- Git options that run other programs or write to files outside the workspace are refused.
- Searching with a regular expression or a glob can no longer freeze the agent; patterns that could run forever are refused.
- Approvals are strict: only a real "yes" approves. Anything else counts as "no".
- Numbers given to file tools must be whole numbers.
- Command line: `--list-models` shows the models you can use; busy servers are retried; the reason a run failed is shown; common tool name variants are understood; and a failing check shows the end of its output.

## 1.91.0

- Browser sign-in now works when the ClawAI extension runs on a Remote SSH host or another VS Code remote extension host: the local callback is exposed through VS Code's managed forwarding instead of sending the browser to the wrong machine's localhost. The same protection applies to MCP OAuth.
- Every change that reaches `main` is a release again. The commit hook automatically advances the delivery minor version, keeps the lockfile and README aligned, and CI refuses a main-bound change whose version did not advance.
- CI is split into parallel version, quality, unit, extension-host, browser, and dependency-audit gates. The VSIX and supply-chain files are built only after all of those gates pass.
- A successful `main` CI run now triggers the Release workflow, which downloads that exact final CI artifact, creates the matching GitHub Release, and publishes the same VSIX to the VS Code Marketplace. Marketplace publication is required rather than silently skipped.

## 1.90.0

- Compare and Compare + Judge now show their work as it happens. Each model gets its own card the moment it starts, the card shows whether the model is connecting, thinking, writing or finishing, and the answer fills in as it is written. While the judge works you see that it is ranking the answers; when the verdict is ready it appears with the winner, each model's rank and score, the judge's reason for each, and its overall rationale. The cards you were watching stay in place when the run ends.
- Screen readers hear each phase change ("kimi-k2.6: Writing", "The judge is ranking the answers…", the winner) without the answer text being read out word by word, and the focus never leaves the box you are typing in. The cards and the verdict fit panels as narrow as 320 pixels, read right to left, and stay legible in light and dark themes.
- The status words on Compare cards (Connecting, Completed, Failed, Timed out) are now translated; they were English in every other language.
- In the forced light and dark themes, the green, red, gold and accent status colours are now chosen to be readable on the forced background.

## 1.89.0

- Compare and Compare + Judge work again. The ClawAI server now answers a comparison straight away and runs the models in the background; the extension used to reject that answer. It now waits on the live stream, shows progress while the models and the judge work, and then shows one card per model with the judge's verdict.
- Autonomous Scoped is described correctly everywhere: it runs routine edits and commands inside the workspace without asking, still asks before commits, pushes, deletes and MCP calls, and a write outside the workspace is refused in every approval level, never offered for approval.
- The command-line agent no longer reports a run as finished when it stopped because it used up its whole tool allowance (for example at `--effort LOW`). It reports it as out of budget (exit 5) and `--auto-continue` carries on.
- Turning off every tool (for example `--disallowed-tools 'workspace.*'`) is now a usage error (exit 2) with a clear message, instead of a raw server error.
- Still on the ClawAI server: a run with memory turned off can still read a saved memory now and then (one of three live checks). Details are in `docs/parity/PARTIAL_REMAINDERS.md`.

## 1.88.0

- Approval choices now do what their names say. Strict asks for every action every time and never reuses an earlier yes. Plan can still read your workspace for context while refusing every edit and command. Autonomous Scoped works inside your workspace and still asks before commits, pushes, deletes and MCP calls (corrected in 1.89.0: it never asked before commands, and a write outside the workspace is refused, not asked about).
- The chat box now remembers Run, Context and Web research after a reload, like Effort, Speed and Approval.
- In the command-line agent, `--disallowed-tools workspace.file` (a tool name on its own) now blocks every action of that tool instead of silently doing nothing, and `--allowed-tools` works the same way.
- In Plan mode, a model that asks to write a file now gets a refusal it can answer with, instead of the whole run ending in an error.
- Attaching to a runner session now warns when none of the runner's folders is open in this window.
- Found on the ClawAI server, not fixed here: a run with memory turned off can still read your saved memories. The exact change is written down in `docs/parity/PARTIAL_REMAINDERS.md`.

## 1.87.0

- Scheduled tasks can follow a calendar, not just "every N minutes". Ask for "weekdays at 9:00" and the agent schedules it. A schedule cannot fire more than every 5 minutes, and tasks still run only while VS Code is open.
- Commands sent to a runner or remote-control machine now use the same safety as the agent's own commands: they no longer see the editor's environment variables, and they follow your command sandbox setting. If you require a sandbox your computer does not have, the command is refused.
- The parity notes now say exactly which remaining features wait on the ClawAI server or on a product decision.
- The command-line agent can now be set up like the chat box: `--effort` (how hard it may work), `--context-mode` with `--context-file` or `--context-selection` (what it is shown first), `--speed`, `--research` (which web tools it may use) and two more approval modes, `autonomous-scoped` and `strict`. A wrong value is refused before anything is sent.
- The agent can now read several pages of one website, and can read a page together with its links. It stays on the same site, reads at most 30 pages, refuses private addresses, and lists every page it could not read and why.
- A new page, `docs/parity/web-research-parity.md`, says what each chat box control sends to the server, and which website abilities still need a server change.

## 1.86.0

- The command-line agent can now read large files in slices, search, find files, edit text precisely, rename and delete, instead of failing on big files.
- It can run long commands (tests, builds) without freezing, keeps the end of long output where errors live, and can run something in the background while it works.
- It can stage, commit, pull, push and switch branches with your repository's own hooks running, only when you allow it with `--allow-tools git-write`. It never forces, resets or bypasses hooks.
- Tool results are always kept small enough for the server to accept.
- You can tell the command-line agent what "done" means: `--done-check "tests=npm test"` runs your own command when it says it finished, and sends it back to work if the command fails.
- Long runs no longer stop when your sign-in expires: with an email and password it signs in again and carries on.
- A new conversation starts with an empty notebook, so notes from an old task cannot steer it.

## 1.85.0

- Safer by default: plugins that come with a project stay off until you approve them, and a plugin's hooks must be approved again whenever their commands change.
- Plugin downloads and marketplaces can no longer reach private network addresses unless you turn that on.
- Git commands the agent runs can no longer execute code hidden in a repository's settings.
- Alerts sent to your chat from a webhook are clearly marked as data, not instructions.
- Stronger masking of keys, tokens and cookies in logs, exports, feedback reports and command-line output. A commit that contains a key is still refused.
- Permission fixes: Strict mode now asks before running things, Plan mode refuses deletions, and a deny rule always wins.
- A new Getting Started walkthrough, plus clearer messages when you are signed out, offline, untrusted or have no models.
- Command-line mode can sign in to OAuth MCP servers, and you can cap a run with a maximum number of tool calls or a time limit.
- Opening a long conversation is much faster: 3,000 messages now appear in under a second.
- Fixed: chat history did not load with the newer server paging format, and a failed sign-in exited with the wrong code on Windows.
- More of the menus and settings are translated in all 12 languages.
- Screenshots and a plain-language user guide in the README.

## 1.84.0

- Messages between agents now reach your other VS Code windows too.
- Continue a runner session from your editor, and hand a finished cloud session's result back into a chat.
- Pairing a phone shows a QR code you can scan.
- Plugin marketplaces can be signed; you choose whether unsigned plugins are refused.
- Command-line mode can resume a conversation, load MCP servers and set permission modes.
- Private (zero-retention) mode also blocks comparisons and hides thread titles.
- The download is about 11 MB smaller and starts faster.
- Thirteen security fixes, including safer artifact uploads, remote commands, plugin downloads and secret masking.
- Larger tap targets and full keyboard support for the new chat controls, checked in light, dark and right-to-left layouts.

## 1.83.0

- You can now let a long command return partial output early instead of blocking the whole turn.
- The agent now sees the browser screenshots it takes, when the model can read images.
- You can now publish an artifact and share it through a sandboxed public link.
- Organizations can now set guardrails on the server: rules, trusted lists, allowed and blocked MCP servers, and redaction of content after a turn or run ends.
- Added a Plugins view (plugin MCP servers and agents, git marketplaces, organization allowlist) and account and organization usage views.
- Routines can run on labelled runners with their own revocable tokens, and resuming a thread checks whether a run is still active. Needs an up-to-date ClawAI backend.

## 1.82.0

- Command-line exit codes changed: 0 ok, 1 failed, 2 usage, 3 auth, 4 denied, 5 budget, 130 aborted. The old 3 (blocked) is now 4 and the old 4 (cancelled) is now 130, so update any scripts that check them.
- You can now connect MCP servers (local or over HTTP, with sign-in). Every call asks first, and organizations can allow or block servers.
- You can now install plugins and use plugin marketplaces, and run the agent from your own code or the command line (`clawai -p`) with text, json or stream-json output.
- "Rewind to here" removes later turns, and checkpoints can restore your code, the conversation, or both.
- Added an optional sandboxed shell (docker, bubblewrap or seatbelt, network off by default), organization permission limits, a dependency audit and `/security-review`.
- You can now open pull requests with approval, get review from several reviewer agents, and fix failing checks with one click. Also new: remote triggers, device pairing, cloud routines and sessions, review comments on GitHub and GitLab, and Slack notifications. Needs an up-to-date ClawAI backend.

## 1.81.0

- You can now schedule tasks (**ClawAI: Manage Scheduled Tasks**) in trusted workspaces, and run saved workflows.
- The agent can work in its own session worktree, message its helper agents, and run commands in the background.
- The agent can run notebook cells through the Jupyter extension.
- You can prepare an artifact for publishing; it is scrubbed and re-checked for secrets first.
- The browser tool can click, type, scroll and take a screenshot.
- The composer lets you reorder attachments, shrinks oversized images, and supports voice dictation and more audio formats. You can also move the chat to the secondary side bar.

## 1.80.0

- The agent can now read PDFs, a few pages at a time. A scanned PDF is reported as scanned instead of as empty.
- Fixed undo history growing in memory over time.

## 1.79.0

- Checked that 21 settings really change behaviour, including that a custom backend setting redirects requests and that malformed hooks are refused. No change to how you use the extension.

## 1.78.0

- Twelve more agent tools were checked in a real editor. No change to how you use the extension.

## 1.77.0

- Fixed: attaching a file no longer costs you the agent and its tools. The file and the agent now arrive together.
- A failed run no longer leaves an orphan upload behind.

## 1.76.0

- Confirmed that the agent can search the web and read a page in a live run.
- Fixed: a web page longer than 65,536 characters ended the run. It is now cut, with a notice the model can act on.

## 1.75.0

- Internal testing fix: test runs no longer count a restarting backend as a model failure. No change to the extension.

## 1.79.0

Minor: every setting is proven to be consumed, not merely contributed.

- **Twenty-one settings written into a real editor and read back** through the
  extension. The inventory said "schema and read path verified; behaviour not
  exercised" for all of them, which is the honest description of a manifest
  entry: it proves a default exists and says nothing about whether anything
  reads the value. A setting that is contributed, documented and never read
  looks identical in the manifest to one that works.
- `backendEnvironment: CUSTOM` is asserted to actually redirect `backendUrl`.
  It is the one setting a user can get wrong and go on silently talking to the
  wrong host.
- Hooks are asserted to be **parsed**, not stored: a valid lifecycle hook
  survives and a malformed one is refused before it can reach the run loop.
- Each setting is written at the scope it declares. The connection settings are
  `machine` scope and VS Code refuses to write them into a workspace at all —
  which is the right call, since a repository must not be able to point a
  user's agent at a different backend by committing a settings file.
- Inventory: 97 of 116 rows PASS, 17 NOT RUN, up from 65 PASS a few releases
  ago.

## 1.78.0

Minor: twelve runtime tools proven reachable in a real editor.

- **Twelve of the twenty-six NOT RUN tools now answer for real** in the
  extension-host lane: planning, journal, workflows, services, quality,
  intelligence, goal, scan, notebook and database. Each had a unit test, which
  proves the code does what it was written to do and says nothing about
  whether the tool is registered, reachable, or given a target it recognises.
- An empty answer is the expected answer in a fresh workspace, so what these
  assert is that a tool answers **in its own shape** — naming the collection it
  owns — rather than refusing or failing to be registered.
- Two refusals are asserted as behaviour, not accidents: `workspace.scan`
  refuses a missing SARIF file _with a reason an agent can act on_, and
  `workspace.database` refuses a workspace target because it does not own one.
- **`runtime.board` is recorded BLOCKED, not failing.** It is registered only
  for sub-agents and is unreachable from an ordinary run by design — the
  inventory said NOT RUN, which read like an omission.

## 1.77.0

Minor: attaching a file no longer costs you the agent.

- **Any request carrying an attachment was routed down the legacy chat path.**
  Runtime V2 had no carrier for files, so the extension fell back — silently,
  and with the agent's tools left behind. Asking _about_ a file worked; asking
  the agent to _do_ something with it quietly got a weaker system.
- The run start now carries `fileIds`, so the file and the agent arrive
  together. Research mode still forces the legacy path; it has no carrier yet.
- The upload is a transaction: acquired before the run, accepted only once the
  run settles without throwing, rolled back otherwise, so a failed run leaves
  no orphan upload.
- A run with no attachment sends no `fileIds` at all rather than an empty
  array, which would make every ordinary run look like one that had
  attachments and lost them.

## 1.76.0

Minor: the agent researches the web for real, and a long page no longer kills
the run that fetched it.

- **`workspace.web` proven live.** In a round the agent searched, found the
  official VS Code documentation URL, fetched the page and listed three
  activation events from it. Search and fetch both go through the research
  service, which holds the provider credentials.
- **A page over 65,536 characters killed the run.** The Runtime V2 JSON
  contract caps any single string at that length, and the fetched page was
  passed through unbounded — so the backend refused the tool result with
  `400 Validation failed` and the run died with nothing naming the field. The
  filesystem read was fixed for this same contract; the web fetch never was.
- The page is now cut rather than refused, with a notice the model can act on
  and a `truncated` flag. Cutting silently would be worse than failing: the
  model reads a truncated page as the whole page and answers confidently about
  content that was never there.

## 1.75.0

Patch in effect, minor by rule 5: rounds stop blaming models for the stack.

- **A restarting backend is no longer a result.** The dev stack rebuilds on
  every source change and serves 502 while it does; rounds recorded those as
  model failures, and one sweep lost fifteen that way. The runner waits for the
  backend before starting and retries a round that hit a 5xx.
- The readiness probe asks `/chat-threads`, not `/health`. That path is served
  by a different service, so it answered 200 while chat-service was still
  rebuilding and the wait returned straight into another 502. A 401 is the
  right answer — it proves the service is up and refusing an unauthenticated
  call.
- Rounds can take several turns in one thread, and a turn can ask for a fresh
  thread, which is what separates remembering a conversation from remembering
  a different one.

## 1.74.0

- Every release now publishes automatically to the VS Code Marketplace and Open VSX.
- The agent remembers earlier turns of a conversation, including long ones. Known gap: it does not yet reliably recall a fact from a different conversation.

## 1.73.0

- Internal testing: the same ten coding tasks now run against every tool-capable model after each release. No change to the extension.

## 1.72.0

- Fixed: an agent's edit could leave the file on disk unchanged while the editor showed the new text. Edits are now saved as part of the change.
- Fixed: `git status` now lists every new file, unstaging works in a repository with no commits yet, and the staged-secret check now recognizes OpenAI and Anthropic keys.

## 1.71.0

- Internal toolchain upgrade and faster tests. No change to the extension.

## 1.70.0

- A finished tool call now says what it did (a command's exit status, how many files were found, why something was refused) instead of only bytes and time.

## 1.69.0

- Fixed: the panel never narrated progress between tool calls. It now shows "Thinking" and the model's own summary.
- A message you type mid-run is confirmed as taken into account, or refused with the reason.

## 1.68.0

- Each line in the tool trail now names its subject: the file read, the command run, the query searched or the address opened.
- A multi-file edit says how many more files it touches.

## 1.67.0

- The agent's conversations no longer appear in your normal chat list. The web app shows them read-only.

## 1.66.0

- All 11 keyboard shortcuts were checked in a real editor. No change to how you use the extension.

## 1.65.0

- 42 of the 43 commands were run from the palette in a real editor and reported no failure. No change to how you use the extension.

## 1.64.0

- Fixed release packaging: the published extension no longer includes the repository's git hook files.

## 1.63.0

- All eight side views were checked to show real content, and each explains why it is empty while you are not connected.

## 1.62.0

- Checked the first run before you connect: the status bar names the backend and connection state, and the setup view names the next step, including trusting the workspace.
- Commands are now run from the palette in testing, not only listed.

## 1.61.0

- Checked that pressing Connect starts a real sign-in flow and that the panel stays usable afterwards.

## 1.60.0

- The chat panel is now tested inside a real editor: onboarding shows the local address and all three backends, and the Connect button works.

## 1.59.0

- Added a test lane that installs the packaged extension into a real editor and checks that all nine views, the commands and the chat panel load.

## 1.58.0

- Fixed the release process: version assets were missing, so releases were not publishing. No change to the extension.

## 1.57.0

- Every command, shortcut, menu entry and view was checked to work, and every title is translated rather than English.

## 1.56.0

- Internal: live checks default to the Ollama connector, so running them costs no paid credit.

## 1.55.0

- Internal: the live check now accepts the multi-file edit format the product uses, removing a wasted tool call per run.

## 1.54.1

- Internal test fix. No change to the extension.

## 1.54.0

- Every setting was checked: it is actually used, its default matches its type, and it has a description and a bound where numeric.

## 1.53.0

- Added tests for the browser, elevation and process tools, confirming they refuse malformed or misaddressed requests.

## 1.52.0

- Added tests for four more tools (database, services, evidence, quality), confirming they refuse misaddressed requests.

## 1.51.0

- Added tests for twelve tools, confirming each refuses a request meant for another tool.

## 1.50.0

- Fixed: a failed tool call was not logged, and creating a file with no path failed with a confusing directory error.
- The error now names the arguments it received, so the model can correct itself on the next call.

## 1.49.0

- Added tests for the Git tool, which refuses to let an argument change the operation being run.

## 1.48.1

- Documentation only: recorded what the installed-extension checks prove about commands.

## 1.48.0

- Added a generated list of every command, setting, view, shortcut and tool with its test status. No change to how you use the extension.

## 1.47.0

- The browser sign-in return page now removes the sign-in code from the address, offers an **Open Chat** button, and shows a plain close instruction when the browser will not close the tab. Available in all 13 languages.

## 1.46.0

- Added an agent SDK (`runAgent`) so other programs can run the agent with their own tools. A failing tool returns a failed result rather than ending the run.

## 1.45.0

- Headless runs no longer pass their own credentials to commands the model runs.
- Headless runs may only run node, npm and npx by default; `--allow-command <name>` allows more.
- Fixed: in headless runs, a symbolic link inside the workspace could be used to read or write outside it. This is now refused.

## 1.44.0

- Added headless mode: `npm run headless -- --prompt "<task>"` runs the agent with no editor and no prompts.
- Exit codes say what happened: 0 completed, 1 failed, 2 unusable, 3 blocked, 4 cancelled, 5 ran out of time or budget.

## 1.43.0

- A flagship delivery can now use any strategy name instead of one of five fixed names.

## 1.42.0

- Added `npm run check:live`, which proves the agent can actually code by running a real task and checking the result.

## 1.41.0

- Fixed: a command that refused to stop could hang the run. Commands are now stopped firmly, including their child processes on Windows.
- The result says whether a process had to be killed.

## 1.40.0

- The agent can now check whether a branch is ready for a pull request and list the blockers in the order to fix them.

## 1.39.0

- Cached prompt tokens are now counted as cached in the token meter, so a cheap conversation no longer looks expensive.

## 1.38.0

- You can now send run traces to your own collector with the `clawAI.telemetryEndpoint` setting. It is off unless you set it, and secrets are removed before sending.

## 1.37.0

- The agent can now import a security scanner report and record its results as findings.

## 1.36.0

- You can now drag files from the editor or explorer into the composer. Hold Shift to insert the path instead of the file contents. Files outside the open folder are refused.

## 1.35.0

- The diagnostic report now says exactly what isolation your machine can give commands, including "none".

## 1.34.0

- The agent can now save a set of agents as a workflow in `.clawai/workflows` and run it again later.

## 1.33.0

- The agent can now set goals with acceptance checks for a run, and cannot finish while a check is still open.

## 1.32.0

- Agents working together can now leave notes for each other on a shared board.

## 1.31.0

- Helper agents can now inherit what the main agent already knows, so they do not repeat its work. Off by default.

## 1.30.0

- The agent can now wait for a file to appear, change, disappear or match a pattern, with a time limit.

## 1.29.0

- You can now add your own sites, such as a dev server, to the browser tool with the `clawAI.browserOrigins` setting.

## 1.28.0

- The agent can now ask a different model for a second opinion, without giving it your files.

## 1.27.0

- Added **ClawAI: Toggle Fast Mode** for quicker replies.

## 1.26.0

- References to a line range are now marked as changed or gone when you save the file.

## 1.25.0

- Added automatic conversation summarizing with the `clawAI.autoCompact` setting. It offers by default.

## 1.24.0

- You can now choose from seven routing strategies, including local models only, privacy first, fastest, strongest and lowest cost.
- The panel warns when the selected model cannot use tools.

## 1.23.0

- Search can now match across line breaks and be limited to file types such as `ts`.

## 1.22.0

- Added a **Needs You** view with a badge that lists runs waiting for your approval or answer.

## 1.21.0

- Added **ClawAI: Open Run Terminal**, where you type a request and the run reports back like a build log.

## 1.20.0

- The model's private reasoning text stays on your machine. The panel shows only how many steps and how large.

## 1.19.0

- A project policy can now refuse or require approval for requests to certain hosts.

## 1.18.0

- Added **ClawAI: Create Checkpoint** and **Restore Checkpoint** for files the agent changed. A restore is previewed, approved and can be undone.

## 1.17.0

- Added **ClawAI: Ask a Side Question**. The answer opens as a document and stays out of your conversation and history.

## 1.16.0

- The agent can now edit a single notebook cell without rewriting the whole notebook. Outputs and metadata are kept.

## 1.15.0

- Added **ClawAI: Attach Terminal Output** to put a terminal's last command and its output in the composer.
- Security fix: secrets such as `GITHUB_TOKEN=...` are now hidden in logs, diagnostics and feedback reports.

## 1.14.0

- Added **ClawAI: Group Conversation** to organize conversations into groups, shown as folders in History.

## 1.13.0

- Added **ClawAI: Open Conversation in New Window**.

## 1.12.0

- Added **ClawAI: Compact Conversation**, which summarizes a long conversation and continues in a new one. The original is kept.

## 1.11.0

- The composer now warns before you send that the model is nearly out of room, keeping space for its reply.

## 1.10.0

- Location and device details are removed from photos you attach, before upload.
- Images are not sent to models that cannot see them, and each request has an image budget.

## 1.9.0

- You can now run your own commands at the start and end of a run and before or after a tool with `clawAI.hooks`.

## 1.8.0

- Added **ClawAI: Select Output Style** (default, concise, explanatory, learning). Projects can define their own in `.clawai/output-styles`.

## 1.7.1

- Fixed: new translations replaced some existing ones (for example in Chinese and Thai).

## 1.7.0

- Your skill files are now slash commands: `.clawai/skills/review.md` becomes `/review`, with arguments.

## 1.6.0

- Twenty commonly used strings were translated, and new text must now be translated before it can ship.

## 1.5.0

- The status line now shows what the agent is doing and which model the next prompt will use.
- Nine more commands have keyboard shortcuts, including stopping a run.

## 1.4.0

- You can now move between turns of a conversation with Alt+Up and Alt+Down, and each turn is labelled for screen readers.

## 1.3.0

- Added a Getting Started checklist (sign in, open a folder, trust it, load models) that hides itself when done.

## 1.2.0

- The agent can now search the web and read a page during a run.

## 1.1.0

- Added **ClawAI: Toggle Focus View** to hide the side panels and keep only the conversation and composer.

## 1.0.0

- You can now rename, archive and restore conversations, and pinned conversations sort first.

## Earlier versions

Versions 0.1.0 to 0.99.0 built the extension up to 1.0.0. Highlights: secure browser sign-in (0.1), Agent mode with reviewed edit previews (0.3), separate editor-tab chats (0.6), attachments (0.9), online research (0.12), external output folders (0.16), clearer failure messages, working file writes and command running (0.47 to 0.61), parallel helper agents, flagship deliveries that survive interruption (0.63), workspace search, the Problems panel and language-server questions (0.66 to 0.70), organization limits, and notifications (0.81 to 0.87), and chat tab markers and `@` mentions (0.98 to 0.99). Full details are in [docs/releases/DETAILED_CHANGELOG.md](docs/releases/DETAILED_CHANGELOG.md).
