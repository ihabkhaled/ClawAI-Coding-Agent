# Create images, audio and short videos

> You, or the agent, can make an image, an audio clip or a short video with a model of your ClawAI account and save it in the workspace.

## Business why

- Pictures for a README, a voice-over for a demo or a short clip for a release note no longer need a trip to the web app.
- Every file is made on the user's own plan, so it is a feature the plan sells, not a cost we hide.
- Requested by the owner, 2026-12-23. _Unknown - ask the owner and record the answer._ (Which kind is wanted most.)

## Product why

- Commands **Create an image with ClawAI**, **Create an audio clip with ClawAI** and **Create a video with ClawAI** (`clawAI.createImage`, `clawAI.createAudio`,
  `clawAI.createVideo`). You pick the model from your signed-in catalogue, describe it, pick length (video) and shape,
  pick a new path inside the workspace and confirm once. The confirmation names the model, length, shape and file and says
  it uses your plan.
- Agent tool `workspace.create-media`: `models` lists the account's models (free); `image`, `audio` and `video`
  `{model, prompt, path, seconds?, shape?}` make one.
- Switch for the agent tool: `clawAI.tools.mediaCreationEnabled` (default `true` since the owner decision of 2026-12-29, machine scope, so only your own settings count). Command
  line: `--create-media`. SDK: `createMedia: {}`. The commands need no switch: you confirm each one yourself.
- Video is 4 to 8 seconds. Shapes: square, portrait, landscape (no square video).

## How it works

- No route of its own exists for starting a generation. The extension opens an archived chat of its own, sends one message
  that names the model, and reads the stored answer. If the answer holds a generation, it reads that row until it ends
  (every 4 s, at most 6 minutes for an image or audio, 15 for a video), then downloads the file from the server's file route.
- Code: `src/core/media-creation*.ts` (limits in `media-creation.constants.ts`, names, byte checks, reply reading), `src/backend/media-creation-client.ts`
  (the one creation), `src/infrastructure/media-creation-flow.ts` (shared by the command and the tool),
  `src/sdk/media-creation-toolkit.ts` (command line), `src/services/features/media-creation-feature.ts` (commands).
- In the editor the file is written by the undoable transaction service and shown in the Artifacts view.

## Before and after

- Before: the agent could describe a picture but not make one; you left the editor to make media.
- After: the file appears in the workspace after one approval.

## How it fails

- The server's safety filter says no: the refusal is shown as written and nothing is tried again, with other words or
  another model.
- Plan or allowance used up, no model for that kind, zero data retention, timeout, bad file: one plain sentence each,
  and nothing is saved.
- Stop (the progress cancel, or a stopped agent run) also stops the server: it stops the chat and cancels the
  generation. The message says which of these happened: stopped on both sides, already finished (the plan may have been
  used), or the server could not be told (it may still finish).

## Security

- The agent tool is asked about in every permission mode, in the editor and on the command line, because it uses the plan.
  The card says "uses your ClawAI plan" first, then model, length, shape and file. Refused in Plan mode, in an untrusted
  workspace and with nobody to ask.
- Only the signed-in user's own routes are called; the address in a row is never fetched, only the server's file route.
- The download is bounded (30 MB image, 45 MB audio and video) and its type comes from its first bytes, not its name or
  header. A file of the wrong kind is dropped. The extension is corrected to match.
- Saved only inside the workspace, through the guarded path, never over an existing file, never in protected places.
- The prompt is user or model text: it is sent to the server like any chat message. Nothing in a repository can widen this.

## What was NOT verified

- Unit tests exist (`tests/unit/media-creation*.test.ts`) but were not re-run for this page. No run against a real server or a real model. The routes and the reply shape come from reading the server source.
- Audio: the chat route starts only image and video models by name. For audio the server's own chat model makes the clip,
  so the picked audio model is named in the message but not forced.
- Music (Lyria) and speech models are told apart by name patterns copied from the server; a new model name may be missed.
- No byte check was done against real files from each provider.

## Where the code and tests are

- Code: see How it works above, plus `src/backend/media-creation-download.ts` and `src/backend/media-creation-error.ts`.
- Tests (in `tests/unit/`): `media-creation.test.ts`, `media-creation-client.test.ts`, `media-creation-feature.test.ts`, `media-creation-tool-executor.test.ts`, `media-creation-toolkit.test.ts`.
- Lists of all commands and settings: [commands reference](commands-reference.md), [settings reference](settings-reference.md). Related: [file-creation](file-creation.md).

## Review when

- A command or setting of this feature is added, renamed or changes its default, or the `--create-media` flag changes.
- A limit in `src/core/media-creation.constants.ts` or `src/backend/media-creation-client.constants.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
