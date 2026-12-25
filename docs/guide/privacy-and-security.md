# Privacy and security

This page explains what leaves your computer, what is kept private, and which
protections you can rely on.

## What is sent, and where

ClawAI Coding Agent is the editor side of your ClawAI backend. It talks to the
backend you chose at sign-in (Local, Cloud or Custom) and to nothing else by
default, except one empty "online" signal once a minute while you are signed in and
VS Code is open. That signal carries nothing about your project, files or prompts. It only
lets the web app show you are here. (The command
line sends the same signal when a person is at the keyboard, and sends nothing when it
runs unattended, for example in CI.)

Sent to your ClawAI backend:

- Your messages, and the workspace context chosen for each request. The **Context**
  view shows exactly which files were included, left out or shortened.
- Attachments, uploaded when the request starts running. Location and device details
  are removed from photos first.
- Web research requests, if you turn **Web research** on.
- Files and media you ask ClawAI to create (documents, diagrams made by a model,
  images, audio, video): the text or prompt you confirmed goes to your server, and the
  finished file is kept in your account's file history. The agent's tools for this are
  off until you turn them on, and you are asked before every file.

Your backend then routes the request to a model. Choosing **Local models only** or
**Privacy first** asks it to prefer models that keep your data closer to home.
Your prompts still go to your backend, which is why the backend's operator is part
of your trust.

Non-local backends must use HTTPS. Plain HTTP is only accepted for `localhost`,
`127.0.0.1` and `claw.local`.

Sent elsewhere, or to another model, only when you set it up:

| You set up              | What goes where                                                                                                      |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Slack notifications     | A short run-finished message, to your Slack webhook.                                                                 |
| Telemetry endpoint      | Run traces, to the OpenTelemetry collector you name. Off by default.                                                 |
| Pull requests           | Through your own `gh` sign-in, to GitHub.                                                                            |
| MCP servers and plugins | To the servers and catalogs you add.                                                                                 |
| Connected platforms     | Requests to the platform you picked, each one asked first. Use my ClawAI connections runs them on the ClawAI server. |
| Second-opinion models   | The uncommitted change, to the one or two models you chose, after you approve each provider. Off by default.         |
| Reviewed auto mode      | The exact call to be approved, to the reviewer model you chose. Off by default.                                      |
| Pull request review     | The changed lines of a pull request, to the selected model. Off by default.                                          |
| Tab completion          | The code around your cursor, to the model you chose. Off by default.                                                 |
| Feedback                | Only after you read the report and choose **Send to ClawAI**.                                                        |
| Failure reports         | Failure codes, tool names, our function names, counts. Off by default.                                               |

The feedback report describes your installation: versions, system, language, backend
address and connection state, chosen modes and model, the last error (with secrets
hidden) and recent run ids, plus the title and notes you type. It has no prompts,
file paths or code. Failure reports hold failure codes, the kind and step of a failure,
built-in tool names, function names and line numbers of this extension, versions and counts, never your code, prompts,
file names, error text or tokens; you can preview, view and
delete them (**ClawAI: Preview Failure Reports**, **View Sent Failure Reports**,
**Delete Failure Reports**), and nothing is sent while zero data retention is on. See
[Failure reports](../wiki/features/failure-reports.md) and
[Telemetry, diagnostics and feedback](../wiki/features/telemetry-diagnostics-feedback.md).

## Secrets stay secret

- **Your password never enters VS Code.** You sign in in the browser. Sign-in
  tokens are kept in your operating system's credential store, never in settings,
  URLs or logs. **ClawAI: Log Out** clears them.
- **Secret-looking files are never read**, including `.env`, key files and files
  named like credentials (`id_rsa`, `passwords.csv`). They cannot be mentioned or
  attached, and every tool refuses them. You can add more exclusions in
  `<workspace>/.clawai/ignore`; you cannot remove the built-in ones.
- **Private files stay private.** Files you list in `<workspace>/.clawai/ignore`,
  `.cursorignore`, `.aiexclude`, `.codeiumignore`, `.clineignore`, `.geminiignore` or
  `clawAI.exclude` are not opened, searched, listed, changed or sent by ClawAI's own file
  tools, in the editor, the command line and the SDK. A terminal command can still read
  them. See [Private files](../wiki/features/private-files.md).
- **Redaction.** Logs, command output, error messages and reports have tokens,
  passwords, API keys, cookies and `Bearer` values replaced with `[REDACTED]`. Pasted
  npm, GitLab, Google, Stripe and SendGrid keys are hidden before text goes to a model,
  and a cut-off private key is hidden to the end of the text. See
  [Sandbox, redaction and secret handling](../wiki/features/sandbox-redaction-secrets.md).
- **Commands cannot see your tokens.** They inherit only a short list of ordinary
  environment variables.
- **Commits are scanned** for keys and tokens before they are made.
- **Hidden text is removed.** Invisible characters in web pages, issues and pull
  request text are replaced with a visible marker before the model reads them.
- **Thinking stays private.** ClawAI reports how much a model thought, never what it
  thought, and never stores or exports it.

## Command line and SDK

**Zero data retention works only in the editor.** The command line (`clawai`) and the
SDK have no zero-retention mode yet, so an organization's zero-day rule does not apply
to them: runs started there are kept on the server like any other. Use the editor
when that rule matters. Files and media made through the SDK or the command line are stored in the account the same way.

## Zero data retention

Turn on `clawAI.zeroDataRetention` when nothing should be kept.

- Run history and checkpoints stay in memory for that session only.
- Every request asks the backend not to keep its content.
- Actions that need server storage are refused: uploading files, publishing pages,
  sharing chats, branching a conversation, comparing models, and creating files or media.
- Failure reports and project note suggestions are not sent or saved.

If your organization sets a retention limit of zero days, this switches on for you.
See [Zero retention and privacy](../wiki/features/zero-retention-privacy.md).

## Organization rules

If you belong to an organization in ClawAI, its administrators can set rules that
apply to you automatically after you sign in. In plain words, they can:

- Limit which models and tools you may use.
- Cap how risky an action may be, and require approval for certain kinds of action.
- Set the loosest approval level you may choose. You can always choose a stricter
  one.
- Block specific paths, commands or websites, and list trusted repositories,
  websites and commands.
- Allow or block MCP servers, and limit which plugin catalogs you can install from.
- Set how long content may be kept.

Organization rules can only make things stricter. They cannot loosen the safety
rules built into the extension.

**Needs:** an organization set up in your ClawAI account.

## Protections that always apply

- **Workspace Trust:** in an untrusted folder, ClawAI cannot collect the workspace,
  change files or run commands.
- **A repository cannot loosen your settings.** Opening someone else's project cannot
  raise your approval level, switch on a tool, add hooks or point the agent at another
  backend. Settings that turn on spending, sending, watching or network features are read
  from your own user settings only; a project's `<workspace>/.vscode/settings.json` can
  only make things stricter.
- **Reviewed edits:** a file is changed only after the exact edit was previewed, and
  only if the file is unchanged since. Paths outside your folder, `.git` and
  credential files are rejected.
- **Files that run code later always ask:** editor tasks, git hooks, CI files, package
  scripts and ClawAI's own settings ask in every mode. See
  [Protected files](../wiki/features/protected-paths.md).
- **Approval cards show the truth:** the full command, request, statement or text, with
  hidden characters spelled out and secrets hidden. A call that cannot be shown honestly
  is not run.
- **No surprise publishing:** commits, pushes and pull requests ask first, and
  deleting, production and admin-level actions have their own safeguards. The agent
  does not run a repository's own git hooks unless you allow it.
- **No wandering onto your network:** the agent's browser and web tool check the address
  they will really contact, refuse local, private and cloud metadata addresses unless
  you allowed that host, and refuse a redirect that leads inside.
- **Approvals expire with context:** an approval covers one exact action and stops
  applying if the account, folder or rules change.
- **Links stay narrow:** a `vscode://` link can only open the chat or a conversation.
  It cannot send a message, run a command or approve anything.
- **Browser files expire:** reports, screenshots, PDFs, traces and downloads saved by
  the agent's browser are deleted after 7 days (`clawAI.browserEvidence.retentionDays`,
  1 to 30).

## Tips

- Keep **Ask for Approval** for code you do not know.
- Review diffs. Approved generated code can still be wrong, so run your own tests.
- To report a suspected vulnerability, do not open a public issue. Follow the
  private reporting steps in [the security policy](../../SECURITY.md).

See also [Running commands safely](running-commands-safely.md) and
[Settings](settings.md).

## Review when

- Something new is sent to the backend, a model or another service, or a default of one of these changes.
- A setting named on this page is added, renamed or changes its default.
- A protection in `SECURITY.md` is added, changed or removed.

Last verified: 2026-12-24 against version 1.148.0.
