/**
 * The page's one script. Every element comes from the fixed lists here and every piece of text goes
 * in with `textContent`. It holds no address: a click sends a number and the host decides.
 */
export const CODE_PAGE_SCRIPT = `(() => {
  const api = acquireVsCodeApi();
  const SVG = 'http://www.w3.org/2000/svg';
  const ATTRIBUTES = {
    path: ['d'],
    polygon: ['points'],
    rect: ['x', 'y', 'width', 'height'],
    text: ['x', 'y'],
  };
  const TONES = new Set(['arrow', 'edge', 'label-box', 'node']);

  function element(tag, className, text) {
    const created = document.createElement(tag);
    created.className = className;
    created.textContent = text;
    return created;
  }

  function button(label, className, message) {
    const created = element('button', className, label);
    created.type = 'button';
    created.addEventListener('click', () => api.postMessage(message));
    return created;
  }

  function link(place) {
    const created = button(place.label, 'place', { type: 'open', index: place.index });
    created.dir = 'ltr';
    return created;
  }

  function drawShape(shape) {
    const names = Object.hasOwn(ATTRIBUTES, shape.kind) ? ATTRIBUTES[shape.kind] : null;
    if (names === null) return [];
    const drawn = document.createElementNS(SVG, shape.kind);
    for (const name of names) drawn.setAttribute(name, String(shape[name]));
    if (shape.kind === 'text') {
      drawn.textContent = shape.text;
      drawn.setAttribute('class', 'label');
      drawn.setAttribute('text-anchor', 'middle');
      drawn.setAttribute('dominant-baseline', 'central');
      return [drawn];
    }
    if (shape.kind === 'rect') drawn.setAttribute('rx', String(shape.radius));
    if (TONES.has(shape.tone)) drawn.setAttribute('class', shape.tone);
    return [drawn];
  }

  function drawBox(box) {
    const group = document.createElementNS(SVG, 'g');
    group.setAttribute('class', 'box');
    group.setAttribute('role', 'button');
    group.setAttribute('tabindex', '0');
    group.setAttribute('aria-label', box.name);
    group.append(...box.shapes.flatMap(drawShape));
    const open = () => api.postMessage({ type: 'open', index: box.index });
    group.addEventListener('click', open);
    group.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      open();
    });
    return group;
  }

  function drawPicture(picture) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + String(picture.width) + ' ' + String(picture.height));
    svg.setAttribute('width', String(picture.width));
    svg.setAttribute('height', String(picture.height));
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', picture.name);
    svg.append(...picture.shapes.flatMap(drawShape), ...picture.boxes.map(drawBox));
    const canvas = element('div', 'canvas', '');
    canvas.append(svg);
    return canvas;
  }

  function drawItem(item) {
    const row = element('li', '', '');
    const text = element('span', '', item.text);
    text.dir = 'auto';
    row.append(text);
    if (item.mark) row.append(element('strong', 'mark', item.mark));
    if (item.detail) {
      const detail = element('p', 'detail', item.detail);
      detail.dir = 'auto';
      row.append(detail);
    }
    if (item.links.length > 0) {
      const places = element('div', 'places', '');
      places.append(...item.links.map(link));
      row.append(places);
    }
    return row;
  }

  function drawSection(section) {
    const list = element(section.ordered ? 'ol' : 'ul', '', '');
    list.append(...section.items.map(drawItem));
    const block = element('section', '', '');
    block.append(element('h2', '', section.heading), list);
    return block;
  }

  function show(page) {
    const title = element('h1', '', page.title);
    title.dir = 'auto';
    const actions = element('div', 'actions', '');
    actions.append(
      ...page.actions.map((label, index) => button(label, 'action', { type: 'action', index })),
    );
    document.getElementById('page').replaceChildren(
      title,
      ...page.notes.map((note) => element('p', 'note', note)),
      actions,
      ...(page.picture ? [drawPicture(page.picture)] : []),
      ...page.sections.map(drawSection),
    );
  }

  window.addEventListener('message', (event) => {
    if (event.data?.type === 'page') show(event.data.page);
  });
  api.postMessage({ type: 'ready' });
})();`;
