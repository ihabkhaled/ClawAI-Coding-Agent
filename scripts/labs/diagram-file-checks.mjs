// Pure checks for the text of one diagram file of each kind. No file or network access.

const PAIRS = { '(': ')', '[': ']', '{': '}' };
const CLOSERS = new Set(Object.values(PAIRS));
const XML_ENTITY = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/u;

/** Bracket balance outside quoted strings; returns an error text or ''. */
export function bracketProblem(text) {
  const stack = [];
  let quote = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote !== '') {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"') quote = ch;
    else if (PAIRS[ch] !== undefined) stack.push(PAIRS[ch]);
    else if (CLOSERS.has(ch) && stack.pop() !== ch) return `unbalanced "${ch}"`;
  }
  if (quote !== '') return 'unterminated string';
  return stack.length > 0 ? `unclosed "${stack.at(-1)}"` : '';
}

/**
 * A small well-formedness check: one root, matching tags, quoted attributes, known entities.
 * Returns { problem, root, names } where names counts element names.
 */
export function parseXml(text) {
  const names = new Map();
  const stack = [];
  let root = '';
  let rootsClosed = 0;
  let pos = 0;
  const fail = (problem) => ({ problem, root, names });
  while (pos < text.length) {
    const lt = text.indexOf('<', pos);
    const between = text.slice(pos, lt === -1 ? text.length : lt);
    if (XML_ENTITY.test(between)) return fail('bad entity in text');
    if (lt === -1) break;
    if (text.startsWith('<!--', lt)) {
      const end = text.indexOf('-->', lt);
      if (end === -1) return fail('unterminated comment');
      pos = end + 3;
      continue;
    }
    if (text.startsWith('<?', lt)) {
      const end = text.indexOf('?>', lt);
      if (end === -1) return fail('unterminated declaration');
      pos = end + 2;
      continue;
    }
    if (text.startsWith('<![CDATA[', lt)) {
      const end = text.indexOf(']]>', lt);
      if (end === -1) return fail('unterminated CDATA');
      pos = end + 3;
      continue;
    }
    if (text.startsWith('<!', lt)) {
      const end = text.indexOf('>', lt);
      if (end === -1) return fail('unterminated doctype');
      pos = end + 1;
      continue;
    }
    const tag =
      /^<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/u.exec(
        text.slice(lt),
      );
    if (tag === null) return fail(`malformed tag near offset ${lt}`);
    const [whole, closing, name, attrs, selfClosing] = tag;
    if (XML_ENTITY.test(attrs)) return fail('bad entity in attribute');
    if (closing === '/') {
      if (attrs.trim() !== '' || selfClosing !== '') return fail(`bad closing tag ${name}`);
      if (stack.pop() !== name) return fail(`mismatched closing tag ${name}`);
      if (stack.length === 0) rootsClosed += 1;
    } else {
      if (stack.length === 0) {
        if (rootsClosed > 0) return fail('more than one root');
        root = name;
      }
      names.set(name, (names.get(name) ?? 0) + 1);
      if (selfClosing === '') stack.push(name);
      else if (stack.length === 0) rootsClosed += 1;
    }
    pos = lt + whole.length;
  }
  if (stack.length > 0) return fail(`unclosed tag ${stack.at(-1)}`);
  if (root === '') return fail('no root element');
  return { problem: '', root, names };
}

function xmlRoot(text, wanted) {
  const parsed = parseXml(text);
  if (parsed.problem !== '') return { error: `not well-formed XML: ${parsed.problem}` };
  if (parsed.root !== wanted) return { error: `root is <${parsed.root}>, expected <${wanted}>` };
  return { names: parsed.names };
}

const SHAPES = ['rect', 'circle', 'ellipse', 'path', 'polygon', 'line', 'polyline', 'text'];

const CHECKS = {
  drawio(text) {
    // A .drawio file is either <mxfile> holding a diagram or a bare <mxGraphModel>.
    const parsed = parseXml(text);
    if (parsed.problem !== '') return `not well-formed XML: ${parsed.problem}`;
    if (!parsed.names.has('mxGraphModel')) return 'no mxGraphModel';
    const cells = parsed.names.get('mxCell') ?? 0;
    return cells >= 2 ? '' : `only ${cells} mxCell (need at least 2)`;
  },
  excalidraw(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      return `not JSON: ${error.message}`;
    }
    if (data?.type !== 'excalidraw') return 'type is not "excalidraw"';
    return Array.isArray(data.elements) && data.elements.length > 0 ? '' : 'elements is empty';
  },
  svg(text) {
    const { error, names } = xmlRoot(text, 'svg');
    if (error !== undefined) return error;
    return SHAPES.some((name) => names.has(name)) ? '' : 'no shape element';
  },
  mermaid(text) {
    const first = text
      .split('\n')
      .find((line) => line.trim() !== '' && !line.trim().startsWith('%%'));
    if (first === undefined) return 'empty';
    if (
      !/^\s*(flowchart|graph|sequenceDiagram|classDiagram|stateDiagram|erDiagram)\b/u.test(first)
    ) {
      return 'no diagram type line';
    }
    return bracketProblem(text);
  },
  plantuml(text) {
    if (!/^\s*@startuml\b/mu.test(text)) return 'no @startuml';
    if (!/^\s*@enduml\b/mu.test(text)) return 'no @enduml';
    return bracketProblem(text);
  },
  graphviz(text) {
    if (!/^\s*(strict\s+)?(di)?graph\b[^{]*\{/mu.test(text)) return 'no graph/digraph opener';
    return bracketProblem(text);
  },
  d2(text) {
    if (!/(->|<->|--)/u.test(text)) return 'no connection (-> or --)';
    return bracketProblem(text);
  },
  structurizr(text) {
    if (!/^\s*workspace\b[^{]*\{/mu.test(text)) return 'no workspace { opener';
    return bracketProblem(text);
  },
};

export const DIAGRAM_KINDS = Object.keys(CHECKS);

/** { ok, problem } for the text of one diagram of the named kind. */
export function checkDiagramText(kind, text) {
  const check = CHECKS[kind];
  if (check === undefined) return { ok: false, problem: `unknown kind ${kind}` };
  if (typeof text !== 'string' || text.trim() === '') return { ok: false, problem: 'empty' };
  const problem = check(text);
  return { ok: problem === '', problem };
}
