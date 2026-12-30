# 0031. Sources and files of an answer are read on the host, and a chart is data

Status: accepted, 2026-12-30.

## Why

- **Business:** the owner asked for charts, sources and downloadable files in the agent chat.
- **Product:** they belong under the answer they came with.
- **Technical:** metadata is server data built partly from model output, and the panel is untrusted.

## Decisions

1. The panel sends only a conversation id (and, for a just-finished answer, its words). The host reads the messages
   and returns sources and file job ids, nothing else from metadata.
2. A file is fetched only on Open or Save as, through the same job routes and size caps as file and media creation.
3. A chart is a fenced ```chart JSON block, validated and drawn on the host into the diagram shapes. Anything that
   does not validate stays as the code written.

## Alternatives

- Sending whole metadata to the panel: it would hand internal fields to the webview.
- Downloading media with the history: spends bandwidth on files nobody opens.

## Consequences

- One extra read of the conversation when it is opened or an answer finishes.
- When the server writes ordered answer blocks, this extra is where they replace the metadata reading.
