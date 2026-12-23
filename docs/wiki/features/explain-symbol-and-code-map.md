# Explain this symbol, and code map

> Two read-only pages about your own code. "Explain This Symbol" says what a name does and who uses it. "Draw a Code
> Map" answers a question such as "how does sign-in work" as a picture of steps that open the code. Every link on both
> pages was checked against the real file before it was shown.

## Why

- Business: a new person on a code base loses days finding where things happen. A page whose links really open the
  right line is trusted; a model answer with an invented file name is not, and is worse than no answer.
- Product: the answer is a page you read beside the editor, not a chat message to scroll back to. A step or a claim
  is one click from the code, and a claim the model could not tie to a line says so.
- Technical: VS Code's own language services find the definition, callers and uses, so the model is not asked to
  search. The model has no tools in either feature. It gets text we read, and we check what it says before showing it.

## How to use it

- **Explain This Symbol** (`clawAI.explainSymbol`): editor right-click menu on a file, or the command palette. Needs a trusted workspace.
- **Draw a Code Map** (`clawAI.codeMap`): command palette. It asks for a question first, then makes two model requests.
- No setting controls either feature. The full lists are in the [commands reference](commands-reference.md) and [settings reference](settings-reference.md).

## Before and after

- Before: asking the agent "what does this do" started a run that could read many files and spend the user's allowance,
  and its file names were only as good as the model's memory.
- After, "Explain This Symbol" (editor right-click menu, or the command palette):
  - Reads the definition (up to 3 places), callers (up to 12) and uses (up to 12) through VS Code's definition,
    reference and call-hierarchy providers. Each provider has a 15 second limit; a provider that fails or is missing
    counts as no answer.
  - Opens each place through the file guard. A place outside the selected folder, excluded, ignored by git or by
    `<workspace>/.clawai/ignore`, too large, or that looks like it holds secrets is not read; the page says how many were skipped.
  - One model question. The model may only cite place ids we made (`P1`, `P2`, ...). An id it invents is removed, and a
    claim left with no place gets a "No checked place" badge.
  - Same file text and same model: the answer is reused from memory in this window, not asked again.
  - "Continue in Chat" opens an ordinary conversation with the explanation as data and no files attached.
- After, "Draw a Code Map":
  - Two model questions. The first picks files from a ranked list of names the file guard allows (at most 1000 names,
    12 files chosen; the first 8 offered names if the model's choice is unusable); the second returns a strict JSON map of steps and arrows.
  - Each step names a file, a line and a copy of that line. The code compares the copy with the real file. A quote a
    few lines away fixes the number; a quote that is nowhere, or far from the named line and in several places, drops the
    step. An arrow with a dropped end is dropped too. The page shows how many steps were left out.
  - The page draws the steps with the shared diagram layout, as boxes you can click or reach with the keyboard (Tab,
    then Enter or Space), and also as a numbered list with the same links, so a screen reader needs no picture.
  - "Open as Markdown" and "Open as SVG" open an unsaved document; nothing is written unless you save it.

## How it fails

- No trusted workspace: both commands say so and do nothing.
- No language service for the file: the explanation uses the selected text or the lines around the cursor, and says that
  callers and uses are unknown.
- The model returns text that is not JSON: "Explain" turns it into claims with no checked place; "Code map" says it
  could not use the answer and draws nothing.
- Every step invented: "Code map" says none of the places were found and draws nothing.
- You cancel: all work stops and no page opens. A file that changed after the page opened can no longer be opened: a
  notice says so.

## Security

- Opt in by use: nothing runs until you run the command. No setting, background job or file watch is added.
- The model has no tools. File names and lines it sends are data: a link opens only a place from our own list, and the
  page sends back a number, never an address or a path.
- The page is a webview with no local resource roots, a policy of `default-src 'none'`, one nonce for its style and its
  script, and no remote load. Text from the model or from your files goes in with `textContent` only. SVG shapes are
  made with `createElementNS` from a fixed list of shape kinds.
- Secrets in the files read are masked before the model sees them. If masking would move a line, the file is left out,
  so no link lands on the wrong line.
- Prompts mark file text as data and cannot be closed early by text inside it.
- No money amount is computed in the page. Both commands send text to your chosen model, so they use your allowance like
  any chat request; the prompt for "Draw a Code Map" tells you it makes two requests.

## Files

- `src/services/features/symbol-explainer-feature.ts`, `src/services/symbol-evidence-collector.ts`,
  `src/core/symbol-explanation.ts` (+ `.constants`, `.types`).
- `src/services/features/code-map-feature.ts`, `src/services/code-map-service.ts`, `src/core/code-map.ts`,
  `src/core/code-map-view.ts` (uses `src/core/diagrams/`).
- Shared page: `src/services/code-page-panels.ts`, `src/core/code-page-html.ts`, `src/core/code-page-script.constants.ts`.
- Shared file guard: `src/services/checked-files.ts`.
- Tests: `tests/unit/{symbol-explanation,symbol-evidence-collector,symbol-explainer-feature,code-map,code-map-view,code-map-service,code-map-feature}.test.ts`.

## Not verified

- The test counts written at the time are not re-checked here. The two commands were not
  run in a real editor, so the real language providers, the panel and a real model answer have not been seen end to end.
- The provider time limit (15 seconds) is only exercised by cancelling, not by a provider that hangs.
- The limits are constants in `src/core/symbol-explanation.constants.ts` and `src/core/code-map.constants.ts`, not user settings.
- Right-to-left layout of the page and high contrast were written for but not looked at.

## Review when

- `clawAI.explainSymbol` or `clawAI.codeMap` is renamed, or a setting for either is added.
- A limit in `src/core/symbol-explanation.constants.ts` or `src/core/code-map.constants.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
