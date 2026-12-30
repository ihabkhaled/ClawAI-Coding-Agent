# Troubleshooting

Start with the logs, then find your problem below.

## View the logs

1. Open the Command Palette (`Ctrl+Shift+P`).
2. Run **ClawAI: Show Logs**. The **ClawAI** output panel opens.

Secrets, tokens and passwords are hidden in the logs, so it is safe to copy lines
into a support request. Remote runs and cloud sessions write to their own output
panels (**ClawAI Cloud Session**, **ClawAI Runner Session**).

To report a problem, run **ClawAI: Send Feedback**. It opens a short report about
your installation, such as versions, connection state and chosen modes, and sends
nothing until you read it and choose **Send to ClawAI**. It contains no prompts,
code or file paths. If you want failed runs reported automatically, see
[Privacy and security](privacy-and-security.md).

## Sign-in problems

**The browser does not open, or you see "Sign-in was not completed".**

1. Choose **Connect to ClawAI** again. Each attempt has a two-minute limit, and a
   new click starts a fresh one.
2. Check the **Frontend** choice on the connection screen. It is the web address
   your browser opens. Cloud and Local are different places.
3. Make sure you approve VS Code on the ClawAI page, then return to the editor.

**"ClawAI could not verify this sign-in."** Go back to VS Code and start again. Do
not reuse an old sign-in tab.

**"Your ClawAI session expired. Reconnect to continue."** Run **ClawAI: Connect**.
If it keeps happening, run **ClawAI: Log Out** first, then connect again.

**Your account must change its password.** ClawAI says so in your language and
opens the page in your browser. After you change it, run **ClawAI: Continue After
Password Change**. In the command line this is exit code 6.

**A custom address is refused.** Use the app's origin, such as `https://example.com`.
Do not include a password, a token or extra query text. Any address other than
`localhost`, `127.0.0.1` and `claw.local` must use `https`.

## Model not available

- **"The selected model is not available."** Run **ClawAI: Refresh Models**, then
  pick a model again or choose **Automatic routing**. The model may have been
  removed, or your plan or organization may not include it.
- **Local models are missing.** The list says when Ollama or llama.cpp models could
  not be loaded. Refresh to retry, and check that the local service is running on
  the backend.
- **"The selected model cannot call tools, so an agent run will not edit files."**
  Choose a model that supports tools for agent work, or switch **Run** to **Chat**.
- **An image was not sent.** The model cannot read images. Choose one that can.
- **Requests stop working after a while.** You may have reached a usage limit. Run
  **ClawAI: Show Usage** to see your day, week and month totals.
- **A provider is down or busy.** The run waits 15 seconds, then 60, and goes on with
  the same model, then switches to a model in `clawAI.fallbackModels` if you listed
  any. A provider that keeps failing is left alone for a few minutes. See
  [Provider outages](../wiki/features/provider-outages.md).

## An approval is waiting

If a run seems stuck, it is often waiting for you.

1. Look for an **Approval required** card in the chat.
2. Open the **Needs You** view in the ClawAI sidebar. It lists every waiting
   approval or question, across all your chats. The **Agents and Runs** view shows
   what is waiting on each row.
3. Choose **Approve** or **Reject**. The run continues.
4. If you see "The approval no longer applies", the workspace or your rules changed
   while it waited. Grant it again, then resume.

Remote commands you did not answer within two minutes are refused automatically.
To avoid many prompts, raise the approval level in a folder you trust, or let
another model answer routine ones (see [Chat and the agent](chat-and-agent.md)).
Writes to files that can run code later (editor tasks, git hooks, CI files, package
scripts) always ask, in every mode.

If your approval level is lower than you chose, a project's settings file may be
holding it back. A warning names the setting; remove that line from
`<workspace>/.vscode/settings.json`.

## A run stopped by itself

- **"The run was stopped: it made the same ... call N times and nothing changed."**
  The agent was looping on one call. Start a new message with exact file paths and a
  concrete next step, or tell it what to do differently.
- **"The run stopped responding."** Nothing but heartbeats arrived for 10 minutes,
  even after one automatic reconnect. Send the task again; check **ClawAI: Show Logs**
  if it repeats. The first message is English in every language; the second is
  translated.
- **The run ended at its limit.** Each effort level caps turns, tool calls and time
  (Ultra, the default, allows up to 100 model turns and 250 tool calls). Choose a
  higher effort, or split the task. A goal-mode run also stops at the limits you set.
- **VS Code closed while the agent worked.** When you come back, ClawAI tells you and
  stops that run. It never repeats the action it was in the middle of; check the files.

## The backend is unreachable

The message is "ClawAI backend is unavailable. Check the app address or start the
services, then retry."

1. Check the **Backend** address on the connection screen.
2. For **Local**, make sure your ClawAI stack is running and `https://claw.local`
   opens in your browser. Your computer must trust its certificate.
3. For **Cloud** (the default) or **Custom**, check your internet connection, VPN or proxy.
4. If requests time out, raise `clawAI.requestTimeoutMs`.
5. Retry, then check **ClawAI: Show Logs** for the error.

Brief outages are retried for you: reads up to 3 tries in 20 seconds, sending a tool
result up to 8 tries in 120 seconds, and starting a run up to 4 tries in 60 seconds
(and only when the server cannot have accepted it). You only see this message after
that allowance is spent.

## Other common problems

- **Nothing changes files.** The folder may be untrusted, or **Plan mode** is on, or
  the approval level is **Plan**. See
  [Running commands safely](running-commands-safely.md).
- **The agent cannot see a file.** Secret-looking files and anything excluded in
  `<workspace>/.clawai/ignore`, `clawAI.exclude` or another tool's ignore file
  (`.cursorignore` and similar) are never read. Check the **Context** view.
- **A feature does nothing.** Many are off until you turn them on in your own user
  settings (a project's settings file cannot). Examples: web requests
  (`clawAI.tools.httpAllowHosts`), shell scripts (`clawAI.tools.shellEnabled`), creating
  files (`clawAI.tools.createFilesEnabled`) and media (`clawAI.tools.mediaCreationEnabled`),
  looking at the editor (`clawAI.tools.editorEnabled`), Tab completion
  (`clawAI.inlineCompletion.enabled`), watching CI (`clawAI.ciWatch.enabled`), pull
  request review (`clawAI.pullRequestReview.enabled`) and following the agent
  (`clawAI.followAgent.enabled`). The [settings page](settings.md) lists them all.
- **"Nearly out of room" or "Context nearly full".** The conversation is close to its
  limit. Choose **Summarize and continue**, or run **ClawAI: Compact Conversation**.
- **Attachments are refused.** Limits are 10 files, 50 MiB each and 100 MiB in total,
  and zero data retention refuses uploads.
- **A feature is "refused" with zero data retention on.** Uploads, publishing, sharing,
  branching, comparing models and creating files or media need the server to keep
  content, so they are refused until you turn `clawAI.zeroDataRetention` off.
- **"Not enough credit to transcribe ..." when reading audio or video.** Reading
  an audio or video file is billed to your credit. Top up, or ask for
  a shorter clip; files over 15 MB are refused before any call. The read is never
  retried automatically, because a retry could bill you twice.
- **A message says "plan limit" instead of "rate limited".** You used up a plan or
  credit allowance. A button on the message (**Upgrade plan** or **Add credit**) opens the
  billing page. Another model hits the same plan limit; used-up credit may fall
  back to an included model. Wait for the reset or change plan. To make these notices
  quieter, set `clawAI.notifications.suppressLimitRefusals`.
- **Some models show `$` marks or look dimmed in the picker.** The marks are a cost
  band (`$` cheap to `$$$$` dearest, `0` free). A dimmed model is outside your free
  allowance but you can still pick it. No marks at all means the backend could not
  say, which is not an error.
- **Pull requests fail.** The GitHub tool `gh` must be installed and signed in.
- **A commit or push says it was refused.** The message says why. A secret in the
  change, a request to skip hooks, or a failing repository hook are the usual reasons;
  repository hooks run only if you turned on `clawAI.git.runRepositoryHooks`.
- **A project script is "not found" on Windows.** Write it with its folder, such as
  `.\gradlew`; the agent no longer looks in the project folder first.
- **A command is refused because of the sandbox.** You named a sandbox this computer does
  not have. Change `clawAI.commandSandbox.mode`, or use `auto`.
- **A hook blocks everything.** A blocking hook that fails, times out (10 seconds) or
  cannot start refuses the call. Fix or remove it in your user settings.
- **An MCP server is refused.** Its sign-in information may be incomplete, its address
  may point inside your network, or your organization may not allow it. If it needs a
  token, run **ClawAI: Save MCP Server Token (Advanced Setup)**.
- **A plugin or catalog is refused.** A catalog on a private or intranet address needs
  `clawAI.allowPrivatePluginSources`; with `clawAI.pluginSignaturePolicy` at `require`, an
  unsigned plugin is refused.
- **A slash command does nothing.** It must be at the very start of the message, and
  its file must be in `<workspace>/.clawai/skills/` with a name of lowercase letters, digits and
  hyphens. If it shares a name with a built-in command, yours is offered as `/repo-<name>`.
- **Terminal output cannot be attached.** VS Code only lets extensions read a terminal
  with shell integration active.
- **Voice dictation is not available.** ClawAI shows what works instead, such as `Win+H`
  on Windows or `Fn` twice on macOS.

## Review when

- An error message quoted on this page changes its words, or a limit it names changes.
- A setting named on this page is added, renamed or changes its default.
- A new "off until you turn it on" feature is added.

Last verified: 2026-12-24 against version 1.148.0.
