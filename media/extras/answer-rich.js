/* global document, window */

// Draws finished answers: Markdown, tables, links, diagrams and formulas. The host parses the answer
// and sends parts, shapes and MathML nodes back; this file only creates elements from fixed lists,
// and puts every piece of answer text in with textContent. A link holds no address the webview could
// follow: clicking it asks the host, which checks the address and opens it. Until the reply arrives,
// and when none does, the answer stays as plain text.
(() => {
  const ID = 'answer-rich';
  const SVG = 'http://www.w3.org/2000/svg';
  const MATHML = 'http://www.w3.org/1998/Math/MathML';
  const MAX_ANSWER_LENGTH = 200_000;
  const MAX_WAITING = 500;
  const SHAPE_ATTRIBUTES = {
    path: ['d'],
    polygon: ['points'],
    rect: ['x', 'y', 'width', 'height'],
    text: ['x', 'y'],
  };
  const TONES = new Set([
    'arrow',
    'edge',
    'edge-dotted',
    'edge-thick',
    'frame',
    'label-box',
    'lifeline',
    'node',
    'note',
    'series-1',
    'series-2',
    'series-3',
    'series-4',
    'series-5',
    'series-6',
  ]);
  const MATH_TAGS = new Set([
    'mfrac',
    'mi',
    'mn',
    'mo',
    'mover',
    'mroot',
    'mrow',
    'mspace',
    'msqrt',
    'msub',
    'msubsup',
    'msup',
    'mtable',
    'mtd',
    'mtext',
    'mtr',
    'munder',
    'munderover',
  ]);
  const DIRECTIONS = new Set(['ltr', 'rtl']);
  const ALIGNMENTS = new Set(['center', 'end', 'start']);
  const MATH_ATTRIBUTES = new Set([
    'accent',
    'class',
    'linethickness',
    'mathvariant',
    'stretchy',
    'width',
  ]);
  const LAID_OUT = new Set(['heading', 'list', 'paragraph', 'quote', 'rule', 'table']);
  const WORD_TAGS = { deleted: 's', emphasis: 'em', strong: 'strong' };
  const labels = document.querySelector('#answerRich')?.dataset ?? {};
  const waiting = new Map();
  let nextId = 0;

  function element(tag, className, text = '') {
    const created = document.createElement(tag);
    created.className = className;
    created.textContent = text;
    return created;
  }

  // The source is written on first opening, so a long thread does not hold every answer twice.
  function sourceToggle(label, source) {
    const details = element('details', 'rich-source');
    const code = element('code', '');
    const block = element('pre', 'rich-code');
    block.dir = 'ltr';
    block.tabIndex = 0;
    block.append(code);
    details.append(element('summary', '', label), block);
    details.addEventListener('toggle', () => {
      if (details.open) code.textContent = source;
    });
    return details;
  }

  function codeBlock(source) {
    const block = element('pre', 'rich-code');
    block.dir = 'ltr';
    block.tabIndex = 0;
    block.append(element('code', '', source));
    return block;
  }

  function drawShape(shape) {
    const names = Object.hasOwn(SHAPE_ATTRIBUTES, shape.kind) ? SHAPE_ATTRIBUTES[shape.kind] : null;
    if (names === null) return null;
    const drawn = document.createElementNS(SVG, shape.kind);
    for (const name of names) drawn.setAttribute(name, String(shape[name]));
    if (shape.kind === 'text') {
      drawn.textContent = shape.text;
      drawn.setAttribute('class', 'rich-label');
      const start = shape.start === 'ltr' || shape.start === 'rtl' ? shape.start : null;
      drawn.setAttribute('text-anchor', start === null ? 'middle' : 'start');
      if (start !== null) drawn.setAttribute('direction', start);
      drawn.setAttribute('dominant-baseline', 'central');
      return drawn;
    }
    if (shape.kind === 'rect') drawn.setAttribute('rx', String(shape.radius));
    if (TONES.has(shape.tone)) drawn.setAttribute('class', `rich-${shape.tone}`);
    return drawn;
  }

  function drawPicture(picture, name) {
    const svg = document.createElementNS(SVG, 'svg');
    const { height, width, x, y } = picture;
    svg.setAttribute('viewBox', [x, y, width, height].map(String).join(' '));
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', name);
    for (const shape of picture.shapes) {
      const drawn = drawShape(shape);
      if (drawn !== null) svg.append(drawn);
    }
    return svg;
  }

  // Scrolls on its own, so it takes focus: a keyboard user can reach the hidden part.
  function scroller(label, content) {
    const canvas = element('div', 'rich-canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'group');
    canvas.setAttribute('aria-label', label);
    canvas.append(content);
    return canvas;
  }

  function drawDiagram(part) {
    const block = element('div', 'rich-block');
    const words = element('details', 'rich-source');
    const list = element('ul', 'rich-words');
    for (const line of part.description) {
      const item = element('li', '', line);
      item.dir = 'auto';
      list.append(item);
    }
    words.append(element('summary', '', labels.inWords), list);
    block.append(
      scroller(part.name, drawPicture(part.picture, part.name)),
      words,
      sourceToggle(labels.showSource, part.source),
    );
    return block;
  }

  function drawMathNode(node) {
    if (!MATH_TAGS.has(node.tag)) return null;
    const drawn = document.createElementNS(MATHML, node.tag);
    for (const [name, value] of Object.entries(node.attributes ?? {})) {
      if (MATH_ATTRIBUTES.has(name)) drawn.setAttribute(name, String(value));
    }
    if (typeof node.text === 'string') drawn.textContent = node.text;
    appendMath(drawn, node.children ?? []);
    return drawn;
  }

  function appendMath(parent, nodes) {
    for (const node of nodes) {
      const drawn = drawMathNode(node);
      if (drawn !== null) parent.append(drawn);
    }
  }

  function drawMath(part) {
    const math = document.createElementNS(MATHML, 'math');
    math.setAttribute('display', part.display ? 'block' : 'inline');
    math.setAttribute('alttext', part.source);
    math.setAttribute('class', 'rich-math');
    appendMath(math, part.nodes);
    if (!part.display) return math;
    const block = element('div', 'rich-block');
    block.append(scroller(labels.formula, math), sourceToggle(labels.showSource, part.source));
    return block;
  }

  function withChildren(node, parts) {
    node.append(...parts.map(drawPart));
    return node;
  }

  // Without a direction of its own, a block inherits the one around it.
  function directed(node, direction) {
    if (DIRECTIONS.has(direction)) node.dir = direction;
    return node;
  }

  // An item that reads the other way than its list keeps the list's side, so every marker stays in
  // the same gutter; its words are isolated in their own direction instead.
  function isolatedRuns(row, parts, direction) {
    let run = null;
    for (const part of parts) {
      if (part.kind === 'list' || part.kind === 'table' || part.kind === 'source') {
        run = null;
        row.append(drawPart(part));
        continue;
      }
      if (run === null) {
        run = directed(element('bdi', ''), direction);
        row.append(run);
      }
      run.append(drawPart(part));
    }
    return row;
  }

  // A picture of a box, not a control: ticking it could change nothing.
  function taskBox(done) {
    const box = element('span', 'rich-task-box', done ? '\u2611' : '\u2610');
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', done ? labels.taskDone : labels.taskOpen);
    return box;
  }

  function drawItem(item, listDirection) {
    const row = element('li', item.nested ? 'rich-nested' : '');
    if (item.task === 'done' || item.task === 'open') {
      row.className = `${row.className} rich-task`.trim();
      row.append(taskBox(item.task === 'done'));
    }
    const odd =
      DIRECTIONS.has(item.direction) &&
      DIRECTIONS.has(listDirection) &&
      item.direction !== listDirection;
    if (odd) return isolatedRuns(directed(row, listDirection), item.children, item.direction);
    return withChildren(directed(row, item.direction), item.children);
  }

  function drawList(part) {
    const list = element(part.ordered ? 'ol' : 'ul', 'rich-list');
    if (part.ordered) list.setAttribute('start', String(part.start));
    for (const item of part.items) list.append(drawItem(item, part.direction));
    return directed(list, part.direction);
  }

  function drawRow(tag, cells, align) {
    const row = element('tr', '');
    for (const [column, cell] of cells.entries()) {
      const side = ALIGNMENTS.has(align[column]) ? align[column] : 'start';
      const drawn = element(tag, `rich-align-${side}`);
      row.append(withChildren(directed(drawn, cell.direction), cell.children));
    }
    return row;
  }

  function drawTable(part) {
    const table = element('table', 'rich-table');
    const head = element('thead', '');
    head.append(drawRow('th', part.head, part.align));
    const body = element('tbody', '');
    for (const cells of part.rows) body.append(drawRow('td', cells, part.align));
    table.append(head, body);
    // The box takes the table's direction too, so a wide one starts at its first column.
    const box = scroller(labels.table, directed(table, part.direction));
    box.className = 'rich-canvas rich-block';
    return directed(box, part.direction);
  }

  // No href: the webview has nothing to navigate to. The title shows where the link really goes.
  function drawLink(part) {
    const link = element('a', 'rich-link');
    link.tabIndex = 0;
    link.title = part.href;
    link.setAttribute('role', 'link');
    const open = (event) => {
      event.preventDefault();
      window.clawExtras.post(ID, { open: part.href });
    };
    link.addEventListener('click', open);
    link.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') open(event);
    });
    withChildren(directed(link, part.direction), part.children);
    // The words name another address than the one that opens: say which one does.
    if (typeof part.host === 'string') {
      const host = element('bdi', 'rich-link-host', ` (${part.host})`);
      host.dir = 'ltr';
      link.append(host);
    }
    return link;
  }

  function drawProse(part) {
    const heading = part.kind === 'heading';
    const block = element('p', heading ? 'rich-heading' : 'rich-paragraph');
    directed(block, part.direction);
    if (heading) {
      block.setAttribute('role', 'heading');
      block.setAttribute('aria-level', String(part.level));
    }
    return withChildren(block, part.children);
  }

  function drawQuote(part) {
    return withChildren(
      directed(element('blockquote', 'rich-quote'), part.direction),
      part.children,
    );
  }

  function inlineCode(text) {
    const code = element('code', 'rich-inline-code', text);
    code.dir = 'ltr';
    return code;
  }

  function drawPart(part) {
    if (part.kind === 'paragraph' || part.kind === 'heading') return drawProse(part);
    if (part.kind === 'list') return drawList(part);
    if (part.kind === 'table') return drawTable(part);
    if (part.kind === 'link') return drawLink(part);
    if (part.kind === 'code') return inlineCode(part.text);
    if (part.kind === 'quote') return drawQuote(part);
    if (part.kind === 'rule') return element('hr', 'rich-rule');
    if (Object.hasOwn(WORD_TAGS, part.kind)) {
      return withChildren(element(WORD_TAGS[part.kind], ''), part.children);
    }
    if (part.kind === 'diagram') return drawDiagram(part);
    if (part.kind === 'math') return drawMath(part);
    if (part.kind === 'source') return codeBlock(part.source);
    return document.createTextNode(part.text);
  }

  function innerParts(part) {
    if (part.kind === 'table') {
      return [part.head, ...part.rows].flat().flatMap((cell) => cell.children);
    }
    return part.children ?? part.items?.flatMap((item) => item.children) ?? [];
  }

  function holdsInlineMath(part) {
    if (part.kind === 'math') return !part.display;
    return innerParts(part).some(holdsInlineMath);
  }

  function showParts({ container, content, node }, parts, direction) {
    // The answer was replaced or removed while the host was working: leave the new one alone.
    if (!node.isConnected || node.data !== content || parts.length === 0) return;
    const drawn = parts.map(drawPart);
    if (parts.some(holdsInlineMath)) {
      drawn.push(sourceToggle(labels.showAnswerSource, content));
    }
    // Laid-out blocks carry their own spacing, so the body stops keeping every line break.
    if (parts.some((part) => LAID_OUT.has(part.kind))) {
      container.dataset.answerMarkdown = 'true';
    }
    node.replaceWith(...drawn);
    directed(container, direction);
  }

  function render(container) {
    delete container.dataset.answerRich;
    const node = container.firstChild;
    const content = node?.data;
    if (typeof content !== 'string' || content.length > MAX_ANSWER_LENGTH) return;
    if (waiting.size >= MAX_WAITING) waiting.delete(waiting.keys().next().value);
    nextId += 1;
    waiting.set(nextId, { container, content, node });
    window.clawExtras.post(ID, { id: nextId, text: content });
  }

  window.clawExtras.on(ID, (reply) => {
    const request = waiting.get(reply?.id);
    if (request === undefined || !Array.isArray(reply.parts)) return;
    waiting.delete(reply.id);
    try {
      showParts(request, reply.parts, reply.direction);
    } catch {
      // A reply this version cannot draw: nothing was replaced, so the plain answer is still there.
    }
  });

  // The rule of src/core/text-direction.ts, for words the host does not lay out (a question card):
  // right to left when the first letter is, or when 30% of the letters are. `auto` only reads the first.
  const RTL_LETTER =
    /[\p{Script_Extensions=Arabic}\p{Script_Extensions=Hebrew}\p{Script_Extensions=Syriac}\p{Script_Extensions=Thaana}\p{Script_Extensions=Nko}\p{Script_Extensions=Adlam}]/u;

  window.clawExtras.textDirection = (text) => {
    const letters =
      String(text)
        .replace(/`[^`\n]*`|(?:https?:\/\/|www\.)[!-~]+/g, ' ')
        .match(/\p{L}/gu) ?? [];
    if (letters.length === 0) return 'auto';
    const rtl = letters.filter((letter) => RTL_LETTER.test(letter)).length;
    return RTL_LETTER.test(letters[0]) || rtl / letters.length >= 0.3 ? 'rtl' : 'ltr';
  };

  window.clawExtras.renderAnswer = render;
  // chat.js runs first, so an answer may have finished before this file arrived.
  for (const container of document.querySelectorAll('[data-answer-rich]')) render(container);
})();
