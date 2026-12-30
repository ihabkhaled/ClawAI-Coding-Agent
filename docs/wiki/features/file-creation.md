# Create real files

> The agent, or you, can turn text into a finished PDF, Word, Excel, PowerPoint or other document in the workspace.

## Business why

- Reports, offers and tables leave the editor as files a customer can open, without copying text into another program.
- Requested by the owner, 2026-12-23. _Unknown - ask the owner and record the answer._ (Demand per format.)

## Product why

- Command **ClawAI: Save Answer or Selection as PDF, Word, Excel…** (`clawAI.createFileFromAnswer`): the selection, or the newest
  answer of the open chat. You pick the format and the name, and confirm once.
- Agent tool `workspace.create-file`: `formats` lists the formats, `create {path, format?, title?, text | sourcePath}` makes one.
- Switch: `clawAI.tools.createFilesEnabled` (user setting, machine scope, on by default since the owner decision of 2026-12-29). Command line: `--create-files`.
  SDK: `fileCreation: true`.
- Formats, exactly the server's export list: txt, md, pdf, docx, csv, json, html, xlsx, pptx, zip, epub, odt, rtf.

## How it works

- Text goes to `POST /file-generations/export`; the job is read until it ends; the file comes from its download route.
- The start is sent once. Status reads wait 1 s, growing to 5 s, for at most 6 minutes. Three failed reads in a row end it.
- `src/core/file-creation.ts` decides the name and scrubs the text, `src/backend/file-creation-client.ts` talks to the
  server, `src/infrastructure/file-creation-flow.ts` is the one path the tool and the command share, and
  `src/sdk/file-creation-toolkit.ts` is the command-line version.
- In the editor the file is written by the undoable transaction service and shown in the Artifacts view.
- No model is called for the conversion. The job counts against the server's limit of jobs at once.

- A file the server makes for a chat answer (1.154.0): when it is ready a message offers Open and Save as
  (`src/services/chat-file-offer.ts`). Dismissed, the file stays on the web; `@clawai` does not offer it.

## Before and after

- Before: the agent could write only text files, so a PDF or Word file meant leaving the editor.
- After: a finished document appears in the workspace, after one approval.

## How it fails

- Old server (404, 405, 501), too many jobs (429), refused text (400), failed job, time out, expired file: one plain
  sentence each, and nothing is written. A plan or credit limit keeps its own message and button.
- Cancel stops the waiting. The server has no route to stop a job, so the file may still appear in your ClawAI files.
- Longer than 200,000 characters (`FILE_CREATION_MAX_SOURCE_CHARS`), a title over 120 or a path over 1,024: refused before sending. Finished file over 32 MB: refused.

## Security

- Asked about in every mode; the card names the file, format, folder and size of the text, and says the server keeps it.
  Refused in Plan mode, in an untrusted workspace, and on the command line with nobody to ask.
- Credentials are masked with the same two passes as a published page. One that survives stops the call.
- **The server keeps the text in the user's file history**, so the start is refused under zero data retention.
- Never overwrites. Protected places (built in and the user's own), paths outside the workspace, names with hidden
  characters and names that end in another format are refused. The command line also keeps to the write scope.
- The file's declared type, first bytes and size must match the format; Office files with macros are refused. Ids are checked
  and the server's own download address is never used. A redirect of the download is an error.

Images, audio, short video and diagram files are other tools: see [media creation](media-creation.md) and [diagram files](diagram-files.md).

## Decisions

- An existing file is never replaced, not even with a question: choose another name. The command suggests a free one.
- Formats the server knows but its export route refuses (calendar, contact, subtitles, images, 3D) are left out.

## Tests and evidence

- `tests/unit/file-creation.test.ts`, `file-creation-client.test.ts`, `file-creation-tool-executor.test.ts`,
  `file-creation-feature.test.ts`, `sdk-file-creation.test.ts`.
- **Verified 2026-12-24:** the four editor-side unit test files passed. **Not verified:** no live server, no real editor window, and no real file of any format was opened. The byte checks were written from the server's source, not from its output.

## Known gaps and risks

- Zero data retention is an editor setting; the command line has none, so there only the approval warns that text is kept.
- A server that sends one of the formats with another inner layout would be refused as not valid.
- `clawai orchestrate` and sub-agents do not get the tool on the command line.

## Open questions

- GAP: should the server offer an export that keeps nothing, so zero data retention can allow it?

## Review when

- The server's export list changes.
- A limit in `src/core/file-creation.constants.ts` changes.
- Zero data retention gets an export that keeps nothing.

Last verified: 2026-12-24 against version 1.148.0.
