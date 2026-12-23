const XML_ENTITIES: Readonly<Record<string, string>> = {
  '"': '&quot;',
  '&': '&amp;',
  "'": '&#39;',
  '<': '&lt;',
  '>': '&gt;',
  '\n': '&#10;',
};

/** Safe as XML text and inside a quoted attribute: no tag, entity or attribute can start in it. */
export function xmlText(value: string): string {
  return value.replace(/["&'<>\n]/gu, (character) => XML_ENTITIES[character] ?? '');
}

/**
 * Inside a Mermaid `"..."` label. Anything that could close the string, open a tag, a formula, a
 * markdown string or an `%%{init}%%` directive becomes an entity code, which Mermaid prints as is.
 */
export function mermaidText(value: string): string {
  return value
    .replace(
      /[^\p{L}\p{M}\p{N}\n .,:()/_+?!=*'-]/gu,
      (character) => `#${String(character.codePointAt(0) ?? 63)};`,
    )
    .replaceAll('\n', '<br/>');
}

/**
 * Anywhere in PlantUML text. `<U+XXXX>` prints one character after the preprocessor has run, so a
 * label cannot call `%getenv`, include a file, load an image or make a link.
 */
export function plantUmlText(value: string): string {
  const code = (character: string): string =>
    `<U+${(character.codePointAt(0) ?? 63).toString(16).toUpperCase().padStart(4, '0')}>`;
  return value
    .replace(/[^\p{L}\p{M}\p{N}\n .,:()/_+?-]/gu, code)
    .replace(/([-/_.])\1+/gu, (run) => run.replace(/[-/_.]/gu, code))
    .replaceAll('\n', '\\n');
}

/** A DOT quoted string. Backslashes are doubled (labels are escStrings) and `&` starts no entity. */
export function dotString(value: string): string {
  const text = value
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"')
    .replaceAll('&', '&amp;')
    .replaceAll('\n', '\\n');
  return `"${text}"`;
}

/** A D2 double-quoted string; `\$` keeps `${...}` from being read as a variable. */
export function d2String(value: string): string {
  const text = value.replace(/["$\\]/gu, (character) => `\\${character}`).replaceAll('\n', '\\n');
  return `"${text}"`;
}

/**
 * A Structurizr DSL string. The language has no escape for a backslash and keeps the one before a
 * quote, so both are replaced; `${` is split because it names a constant or environment variable.
 */
export function structurizrString(value: string): string {
  const text = value
    .replaceAll('\n', ' ')
    .replaceAll('"', "'")
    .replaceAll('\\', '/')
    .replaceAll('${', '$ {');
  // A lone brace as the last word of a line would open or close a block.
  return `"${text === '{' || text === '}' ? `'${text}'` : text}"`;
}
