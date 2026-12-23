# Required password change, and plugin file checks in the editor

> Three small things: a clear notice when an account must change its password, private keys that are cut off are fully hidden, and the editor checks plugin files as you type.

## Required password change

- **What:** when an account must change its password (an administrator reset it, for example), every ClawAI service
  answers HTTP 403 with the code `PASSWORD_CHANGE_REQUIRED`. The extension and the CLI now say so and point at the web
  app's change-password page.
- **Business why:** a person whose password was reset saw a raw server message and no way forward.
- **Product why:** one clear sentence, one button, then carry on.
- **Technical why:** the refusal is 403, not 401. The session is good, so nothing is retried and nobody is signed out.

| Surface                     | Before                                      | After                                                           |
| --------------------------- | ------------------------------------------- | --------------------------------------------------------------- |
| Sign-in, refresh, chat, run | The server's English sentence with its code | A translated message with **Change password** and **Try again** |
| `@clawai` chat participant  | The same raw sentence                       | The translated message with a link to the page                  |
| Command line                | Raw HTTP body, exit 1 or 3                  | The page address and exit 6 (`password-change-required`)        |
| CLI token refresh           | "Sign in again", which does not help        | The same address and exit 6                                     |

- **How:** `src/core/password-change.ts` recognises the refusal and builds the address;
  `src/services/password-change-notice.ts` shows the notice; `src/services/features/password-change-feature.ts` watches
  for it and handles **Try again**. The commands are also in the palette: **Change Password in Browser** (`clawAI.changePassword`) and **Continue After Password Change** (`clawAI.resumeAfterPasswordChange`).
- **Try again:** the token is renewed, because one signed before the change stays refused until it expires. Changing the
  password closes every other session, usually this editor's too; then the normal browser sign-in opens. The refused
  request is not sent again by itself: the person sends it again.
- **How it fails:** an invalid web app address shows an error and opens nothing. If the browser does not open, the
  address is shown. If the password was not changed, the notice appears again. For a server on `localhost` the CLI names
  the page but not the address, because the API port does not say where the web app is.
- **Security:** neither password is ever asked for, read or sent. The address comes only from the machine-scoped
  connection settings and passes their checks (https, or http on this machine; no credentials, query or fragment).
  Only the structured code counts, so a message or a page that mentions the code changes nothing.

## Private keys that were cut off

Text with a private key header but no end line was shown as it was. Everything from the header to the end of the text is
now hidden (`src/core/redaction-linear.ts`, `src/core/redaction-linear.constants.ts`). JSON output of the CLI hides it inside its own string, so each line still parses.

## Checks for plugin files

- **What:** `clawai-plugin.json` and `clawai-marketplace.json` get completion and error marks in the editor, from
  `schemas/clawai-plugin.schema.json` and `schemas/clawai-marketplace.schema.json`, wired in `package.json` under `contributes.jsonValidation`. The same list also covers `<workspace>/.clawai/policies/policy.json`, `<workspace>/.clawai/agents/agents.json`, `<workspace>/.clawai/mcp.json` and `<workspace>/.clawai/workflows/*.json`.
- **Why:** a plugin author found a mistake only when the install was refused.
- **How it stays true:** `tests/unit/plugin-json-schemas.test.ts` gives the same valid and invalid samples to the schema
  and to the installer's parser and requires the same answer, and compares the field names and hook events.
- **Security:** the schema only helps while writing. The installer's own parser still decides.

## Not verified

- No live run against an account that must change its password, and no real VS Code run of the notice.
- A text-only mention of a private key header now hides the text after it as well.

## Where the code and tests are

- Password change: `src/core/password-change.ts`, `src/services/password-change-notice.ts`, `src/services/features/password-change-feature.ts`; tests `tests/unit/password-change.test.ts`, `tests/unit/password-change-feature.test.ts`. Exit code 6 is described in [headless-cli](headless-cli.md).
- Plugin schemas: `schemas/clawai-plugin.schema.json`, `schemas/clawai-marketplace.schema.json`; test `tests/unit/plugin-json-schemas.test.ts`. See also [plugins-hooks](plugins-hooks.md).
- There is no setting for these. Lists of all commands and settings: [commands reference](commands-reference.md), [settings reference](settings-reference.md).

## Review when

- The `PASSWORD_CHANGE_REQUIRED` code, exit code 6 or one of the two password commands changes.
- A plugin or marketplace field is added (change the schema and the installer's parser together).

Last verified: 2026-12-24 against version 1.148.0.
