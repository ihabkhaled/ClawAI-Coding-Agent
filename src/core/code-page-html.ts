import { CODE_PAGE_SCRIPT } from './code-page-script.constants';
import { copyrightMarkup } from './copyright-markup';
import { xmlText } from './diagrams/diagram-escape';

import type { CodePageShell } from './code-page.types';

const RIGHT_TO_LEFT = /^(?:ar|fa)\b/iu;

/**
 * The empty page that code explanations and code maps are drawn in. Same policy as the pairing
 * panel: nothing loads from anywhere, and only the nonce's style and script run. The content
 * arrives as a message, so no model or repository text is ever part of this markup.
 */
export function codePageHtml(shell: CodePageShell): string {
  const nonce = xmlText(shell.nonce);
  const direction = RIGHT_TO_LEFT.test(shell.language) ? 'rtl' : 'ltr';
  return `<!doctype html>
<html lang="${xmlText(shell.language)}" dir="${direction}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${xmlText(shell.title)}</title>
<style nonce="${nonce}">
body{font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);color:var(--vscode-foreground);padding:16px 24px;line-height:1.5}
main{max-inline-size:960px;margin-inline:auto}
h1{font-size:1.5em}
h2{font-size:1.15em}
li{margin-block-end:12px}
.note,.detail,.copyright-notice{color:var(--vscode-descriptionForeground)}
.note,.detail{margin-block:4px}
.actions,.places{display:flex;flex-wrap:wrap;gap:8px;margin-block:4px}
button{font:inherit;border:0;border-radius:2px;cursor:pointer}
.action{padding:4px 12px;color:var(--vscode-button-foreground);background:var(--vscode-button-background)}
.place{padding:0;text-align:start;overflow-wrap:anywhere;color:var(--vscode-textLink-foreground);background:none;text-decoration:underline}
.mark{margin-inline-start:8px;padding:0 6px;border:1px solid var(--vscode-editorWarning-foreground);border-radius:2px;font-size:.85em}
button:focus-visible{outline:2px solid var(--vscode-focusBorder);outline-offset:2px}
.canvas{overflow-x:auto;margin-block:16px;border:1px solid var(--vscode-panel-border)}
svg{display:block;margin-inline:auto;direction:ltr}
.label{fill:var(--vscode-foreground);font-size:12px;unicode-bidi:plaintext}
.node{fill:var(--vscode-editorWidget-background);stroke:var(--vscode-focusBorder)}
.edge{fill:none;stroke:var(--vscode-descriptionForeground)}
.arrow{fill:var(--vscode-descriptionForeground)}
.label-box{fill:var(--vscode-editor-background)}
.box{cursor:pointer;outline:none}
.box:hover .node,.box:focus-visible .node{stroke-width:3px}
@media (forced-colors:active){.node,.label-box{fill:Canvas}.node,.edge{stroke:CanvasText}.arrow,.label{fill:CanvasText}}
</style>
</head>
<body>
<main id="page"></main>
<footer>${copyrightMarkup(xmlText(shell.rightsReserved))}</footer>
<script nonce="${nonce}">
${CODE_PAGE_SCRIPT}
</script>
</body>
</html>`;
}
