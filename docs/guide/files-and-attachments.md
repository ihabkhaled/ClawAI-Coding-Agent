# Files and attachments

The better the agent's view of your code, the better its answer. This page shows
every way to point it at the right material, and what it can make for you.

## Mention files with @

1. In the chat box type `@` at the start of a word.
2. A list of files and folders from your workspace appears. Keep typing to narrow it: `@wcs`
   finds `workspace-context-service.ts`, because letters only have to appear in
   order.
3. Choose a file with Enter or a click. It is added to your message, and the file
   is read into context when you send.

An `@` inside an email address or a word is ignored, so ordinary text is safe.
Files you list as private (see the end of this page) do not appear in the list.

## Line references

To pull in exact lines, write the path, a colon and a line range:

- `src/app.ts:40-80` for lines 40 to 80.
- `src/app.ts:12` for one line.
- `@src/app.ts:40-80` works too, which is what the mention list inserts.

Up to 20 references are read from one message. This works whatever is open or
selected in the editor.

## Links

Paste a web address into your message. With web search on **Automatic** (the default)
the agent can open and read the page itself; with web search off it cannot.

## Drag and drop

- **From the Explorer or an editor tab:** drop the file on the chat box to mention
  it. Hold `Shift` while dropping to insert the path as plain text instead, which
  is what you want for "rename this file" rather than "read this file". Only files
  inside the open folder are accepted.
- **From your computer's file manager:** drop files to attach them.
- You can also paste an image straight into the chat box, or use the paperclip
  (**Attach files**).

## Attachments

Attach screenshots, images, documents, PDFs, spreadsheets, source files, audio and
video. Limits:

- Up to 10 files per message.
- Up to 50 MiB each and 100 MiB in total. A file over 4 MiB is uploaded in pieces, so
  a dropped connection repeats only one piece.
- Every upload is virus-scanned by the server before it is used.
- Large photos (JPEG, PNG, WebP) are shrunk automatically before they are sent, and
  location and device details are removed from them.
- HEIC, AVIF, TIFF and BMP pictures are sent as they are, with their location and device
  details; the server converts them to JPEG, which drops those details, and does not keep the original.
- Files whose names look like they store credentials, such as `.env`, `id_rsa` or
  `passwords.csv`, are refused by name.

Things to know:

- Attachments are sent to your ClawAI backend when your message starts running.
- If the selected model cannot read images, the panel says the image was not sent.
  Pick a model that can.
- **Reorder** attachments by dragging them, or with the **Move earlier** and
  **Move later** buttons.
- With zero data retention on, uploads are refused. See
  [Privacy and security](privacy-and-security.md).

See [Vision, attachments, documents and media read](../wiki/features/vision-attachments-media.md).

## PDFs, office documents, images and recordings in your project

- Attach a PDF to a message like any other file.
- The agent can also read a PDF that is in your project, a few pages at a time. The
  text is extracted by your ClawAI backend. If a PDF is only scanned pages, the
  agent is told so instead of getting an empty result.
- It reads Word (`.docx`), Excel (`.xlsx`), PowerPoint (`.pptx`) and RTF files the same
  way. These have no pages, so the text comes back whole. A workbook shows one block
  per sheet, a deck one block per slide with its speaker notes.
- The file is sent to your backend to read and is not kept: it does not appear in your
  file list.
- **Audio and video** (mp3, m4a, wav, ogg, flac, aac, webm, mp4, mov, mkv) are read
  as a transcript through your backend. This is **billed to your credit**, files over
  15 MB are refused before any call, and a read is never retried by itself because a
  retry could bill you twice. The picture of a video is not returned, only the words.
- **Images** (png, jpeg, webp) are looked at with the `vision.describe` tool: up to 8 MB,
  up to 20 looks per run. Reading an image file never calls a paid model by itself.
  For gif, bmp, ico, tif, heic, avif, the agent says what the file is and asks you to
  attach it to the message instead.
- The SDK and command line read these formats too (PDF, DOCX, XLSX, PPTX, RTF) through your
  backend. The file must be inside the workspace and no larger than 5 MB; a PDF page range is
  chosen with `startLine` and `endLine`. If the backend is old, unreachable or not configured,
  the agent gets a clear error.

**Needs:** your ClawAI backend for document text and transcripts.

## Terminal output

1. Run **ClawAI: Attach Terminal Output**.
2. Pick the terminal.
3. Its recent output is inserted into your message.

VS Code only lets extensions read a terminal that has **shell integration** active.
If yours does not, ClawAI tells you it cannot read that terminal.

You can also start a fix from the last failure: **ClawAI: Fix Last Terminal Failure
with ClawAI**. See [Terminal integration](../wiki/features/terminal.md).

## Your editor

**ClawAI: Attach from the Editor** (also a button in the message box) puts your open
files, selection, the Problems panel, the last terminal commands with their output, or
a debugger that is paused at a breakpoint into your message as text, for you to read
and send. **ClawAI: Attach Paused Debugger State** does the debugger part alone.

The agent can look at the same things itself when you turn on `clawAI.tools.editorEnabled`
(off by default, your own settings only). It never types in a terminal, never evaluates
an expression and never continues a program; terminal and debugger reads ask you every
time. See [Look at the editor](../wiki/features/editor-readers.md).

## Browser pages

When the agent has opened a page in its own browser, choose the globe button
(**Attach the agent browser page**) or run **ClawAI: Attach Agent Browser Page**.
You are offered **Page text and screenshot** or the page text alone. If the
screenshot is too large, only the text is attached. If the agent has no page open, ClawAI says so.

After the agent checks a page you also get one report with the steps, screenshots
and errors. Those files are deleted after 7 days by default
(`clawAI.browserEvidence.retentionDays`, 1 to 30). See
[Browser evidence report](../wiki/features/browser-evidence.md).

## Voice dictation

Choose the microphone button (**Dictate**), speak, and your words appear in the
chat box. Choose it again to stop.

Dictation depends on your editor and system. If it is not available, ClawAI shows a
notice with what works instead, such as `Win+H` on Windows or pressing `Fn` twice on
macOS, or getting the VS Code Speech extension.

## Files the agent can make for you

All of these ask first, because they use your account.

- **Documents.** **ClawAI: Save Answer or Selection as PDF, Word, Excel…** turns text
  into a finished PDF, Word, Excel, PowerPoint, OpenDocument, RTF, EPUB, CSV, JSON, web
  page, Markdown, text or ZIP file in your workspace, after one confirmation. The agent
  can do the same while `clawAI.tools.createFilesEnabled` is on (the default).
  The text is sent to your ClawAI server, which keeps it in your file history. A file
  that already exists is never replaced. See [Create real files](../wiki/features/file-creation.md).
- **Images, audio and short videos.** **ClawAI: Create an image with ClawAI**, **Create
  an audio clip with ClawAI** and **Create a video with ClawAI** make a file with a model
  of your account and save it in the workspace. Each file uses your plan and asks first;
  the agent can do it too while `clawAI.tools.mediaCreationEnabled` is on (the
  default). If a file was made but could not be saved, it is kept in your account and
  **Save again** saves it without paying twice. See
  [Create images, audio and short videos](../wiki/features/media-creation.md).
- **Diagram files.** **ClawAI: Convert Mermaid Diagram to a File…** and **ClawAI: Draw a
  Diagram of This Folder or File** make draw.io, Excalidraw, Mermaid, PlantUML, Graphviz,
  D2, Structurizr or SVG files on your own computer; nothing is uploaded. See
  [Diagram files](../wiki/features/diagram-files.md).
- **Notebooks.** The agent can edit one cell of a Jupyter notebook without rewriting
  the file. See [Notebooks](../wiki/features/notebooks.md).
- **Understand your code.** **ClawAI: Explain This Symbol** and **ClawAI: Draw a Code
  Map** answer with pages whose links were checked against your real files. See
  [Explain this symbol, and code map](../wiki/features/explain-symbol-and-code-map.md).

Zero data retention refuses file and media creation. Creating files is refused in Plan
mode and in an untrusted workspace.

## What the agent will not read

Secret-looking files (`.env`, key files, credential files), your `.git` folder and
dependency folders are never read, and you cannot mention them.

To keep more private, list patterns in `<workspace>/.clawai/ignore` (one per line) or
in the `clawAI.exclude` setting. ClawAI also honours the ignore files other tools use:
`.cursorignore`, `.aiexclude`, `.codeiumignore`, `.clineignore` and `.geminiignore`, in
any folder, written like `.gitignore`. A file listed in any of them is not opened,
searched, listed, changed or sent by ClawAI's own file tools, in the editor, the command
line and the SDK. A terminal command can still read it. The **Context** view shows what
was included, excluded and shortened for each request. See
[Private files](../wiki/features/private-files.md).

## Review when

- An attachment limit, a readable file kind or an ignore-file name changes.
- A command or setting named on this page is added, renamed or changes its default.
- `src/core/chat-attachment.ts` or `src/core/file-range-reference.ts` changes a limit.

Last verified: 2026-12-24 against version 1.148.0.
