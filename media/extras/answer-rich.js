/* global document, window */

// Draws the diagrams and formulas of finished answers. The host parses the answer and sends shapes
// and MathML nodes back; this file only creates elements from fixed lists, and puts every piece of
// answer text in with textContent. Until the reply arrives, and when none does, the answer stays as
// plain text.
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
  const MATH_ATTRIBUTES = new Set([
    'accent',
    'class',
    'linethickness',
    'mathvariant',
    'stretchy',
    'width',
  ]);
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
      drawn.setAttribute('text-anchor', 'middle');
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
    for (const line of part.description) list.append(element('li', '', line));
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

  function drawList(part) {
    const list = element(part.ordered ? 'ol' : 'ul', 'rich-list');
    if (part.ordered) list.setAttribute('start', String(part.start));
    for (const item of part.items) {
      const row = element('li', item.nested ? 'rich-nested' : '');
      row.dir = 'auto';
      list.append(withChildren(row, item.children));
    }
    return list;
  }

  function drawProse(part) {
    const heading = part.kind === 'heading';
    const block = element('p', heading ? 'rich-heading' : 'rich-paragraph');
    block.dir = 'auto';
    if (heading) {
      block.setAttribute('role', 'heading');
      block.setAttribute('aria-level', String(part.level));
    }
    return withChildren(block, part.children);
  }

  function inlineCode(text) {
    const code = element('code', 'rich-inline-code', text);
    code.dir = 'ltr';
    return code;
  }

  function drawPart(part) {
    if (part.kind === 'paragraph' || part.kind === 'heading') return drawProse(part);
    if (part.kind === 'list') return drawList(part);
    if (part.kind === 'code') return inlineCode(part.text);
    if (part.kind === 'strong') return withChildren(element('strong', ''), part.children);
    if (part.kind === 'diagram') return drawDiagram(part);
    if (part.kind === 'math') return drawMath(part);
    if (part.kind === 'source') return codeBlock(part.source);
    return document.createTextNode(part.text);
  }

  function holdsInlineMath(part) {
    if (part.kind === 'math') return !part.display;
    const inner = part.children ?? part.items?.flatMap((item) => item.children) ?? [];
    return inner.some(holdsInlineMath);
  }

  function showParts({ container, content, node }, parts) {
    // The answer was replaced or removed while the host was working: leave the new one alone.
    if (!node.isConnected || node.data !== content || parts.length === 0) return;
    const drawn = parts.map(drawPart);
    if (parts.some(holdsInlineMath)) {
      drawn.push(sourceToggle(labels.showAnswerSource, content));
    }
    // Laid-out blocks carry their own spacing, so the body stops keeping every line break.
    if (parts.some((part) => part.kind === 'paragraph' || part.kind === 'list')) {
      container.dataset.answerMarkdown = 'true';
    }
    node.replaceWith(...drawn);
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
      showParts(request, reply.parts);
    } catch {
      // A reply this version cannot draw: nothing was replaced, so the plain answer is still there.
    }
  });

  window.clawExtras.renderAnswer = render;
  // chat.js runs first, so an answer may have finished before this file arrived.
  for (const container of document.querySelectorAll('[data-answer-rich]')) render(container);
})();
