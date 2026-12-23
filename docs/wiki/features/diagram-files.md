# Diagram files

> The agent, the command line and two commands can make diagram files that open in draw.io, Excalidraw, Mermaid,
> PlantUML, Graphviz, D2 and Structurizr, or as an SVG picture. Everything is made on your computer; no diagram is uploaded.

## Why

- Business: teams keep diagrams in the tool they already use. An answer that can only be read in our panel is not kept.
- Product: a person gets a file they can open, move boxes in and commit, instead of text to paste into a converter site.
- Technical: a model writes draw.io XML or Excalidraw JSON badly and at length. Here it gives a short list of nodes and
  edges, and tested code does the format, the escaping and the positions.

## Before and after

- Before: the panel could draw a Mermaid block. Saving it for another tool was up to the user.
- After: one checked graph model (`src/core/diagrams/diagram-model.ts`), one layout and eight writers, reached three ways.
  - Tool `workspace.diagram`: `formats`, `render` (returns text) and `create` (writes a new file; tool contract in [agent-tools-reference](agent-tools-reference.md)).
  - Command line `--diagrams` and SDK option `diagrams: true`. Off by default, because each offered tool costs tokens every turn.
  - "Convert Mermaid Diagram to a File…" (`clawAI.saveDiagramAs`) turns the Mermaid flowchart in the selection, the open file or the clipboard into another format.
    "Draw a Diagram of This Folder or File" (`clawAI.drawDiagram`) asks your chosen model for a graph, then saves it the same way.

## Formats

| Format      | File          | What changes                                                                            |
| ----------- | ------------- | --------------------------------------------------------------------------------------- |
| draw.io     | `.drawio`     | Nothing                                                                                 |
| Excalidraw  | `.excalidraw` | Cylinders and hexagons become rectangles                                                |
| Mermaid     | `.mmd`        | The title becomes a comment                                                             |
| PlantUML    | `.puml`       | Diamonds become hexagons                                                                |
| Graphviz    | `.dot`        | Nothing                                                                                 |
| D2          | `.d2`         | The title becomes a comment                                                             |
| SVG         | `.svg`        | Nothing                                                                                 |
| Structurizr | `.dsl`        | Every node is a software system; shapes, line styles and "no arrow" have no place there |

## How it fails

- Limits (`src/core/diagrams/diagram-model.constants.ts`): 150 nodes, 300 edges, 30 groups, 300 characters a label. Over a limit, or with an unknown node, shape or field,
  the whole diagram is refused with the reason.
- Mermaid input (`src/core/diagram.constants.ts`): flowcharts up to 8,000 characters and 60 nodes, with subgraphs. Other diagram types, and arrows to a whole
  subgraph, are refused rather than drawn wrong. Colours and click targets are left out.
- An existing file is never replaced.
- If the model answers with anything but one valid diagram, nothing is saved.
- Lines are straight in SVG and Excalidraw and can cross a box in a busy diagram. Groups do not nest.

## Security

- Labels and model answers are untrusted. Every id is replaced by our own, control characters are removed, and each writer
  escapes for its own format. SVG holds only shapes and text; draw.io labels are plain text; PlantUML characters that could
  start a directive, function, image or link are written as character codes.
- Files are written through the reviewed edit path and the same permissions as any new file. In the SDK and the command line
  the write scope and the protected-file check apply too.
- "Draw a diagram" sends project text to the model you chose: one file's text, or for a folder up to 80 file names with
  their import lines. Your excluded files, `<workspace>/.clawai/ignore`, secret-looking names and secret-looking values stay out.
- The commands do nothing in an untrusted workspace.

## Official sources, read on 2026-12-23

- draw.io: [file format](https://www.drawio.com/docs/reference/file-format/),
  [styles](https://www.drawio.com/docs/reference/diagram-generation/style-reference/),
  [XML reference](https://raw.githubusercontent.com/jgraph/drawio-mcp/main/shared/xml-reference.md)
- Excalidraw: [JSON schema](https://plus.excalidraw.com/docs/sdk/codebase/json-schema), and the element types in
  [the source](https://github.com/excalidraw/excalidraw)
- Mermaid: [flowchart syntax](https://mermaid.js.org/syntax/flowchart.html)
- PlantUML: [deployment diagram](https://plantuml.com/deployment-diagram), [preprocessing](https://plantuml.com/preprocessing),
  [Creole](https://plantuml.com/creole)
- Graphviz: [the DOT language](https://graphviz.org/doc/info/lang.html)
- D2: [strings](https://d2lang.com/tour/strings), and [the parser source](https://github.com/terrastruct/d2)
- Structurizr: [DSL language reference](https://docs.structurizr.com/dsl/language), and
  [the parser source](https://github.com/structurizr/java)
- SVG 2: [painting](https://www.w3.org/TR/SVG2/painting.html), [styling](https://www.w3.org/TR/SVG2/styling.html) and, in
  part, [text](https://www.w3.org/TR/SVG2/text.html). The value `dominant-baseline="central"` was not confirmed there.

## Tests and code

- Code: `src/core/diagrams/` (model, layout, writers, Mermaid reader, prompt), `src/services/features/diagram-export-feature.ts`.
- Unit tests in `tests/unit/`: `diagram-model.test.ts`, `diagram-layout.test.ts`, `diagram-writers.test.ts`, `diagram-mermaid-reader.test.ts`, `diagram-prompt.test.ts`, `diagram-tool-executor.test.ts`, `diagram-toolkit.test.ts`, `diagram-export-feature.test.ts`.

## Not verified

No file has been opened in any of the real tools (draw.io, Excalidraw and the others) yet, and no real editor run is recorded.

## Review when

- A format is added or removed, or a limit in `src/core/diagrams/diagram-model.constants.ts` changes.
- `--diagrams` or the `workspace.diagram` operations change, or an output file has been opened in the real tool.

Last verified: 2026-12-24 against version 1.148.0.
