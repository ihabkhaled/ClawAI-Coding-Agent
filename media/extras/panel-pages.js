/* global document, window */

// The pages drawn inside the panel. The host sends text and action numbers; nothing here is
// ever read as markup, and no command name ever reaches the panel.
(() => {
  const ID = 'panel-pages';
  const byId = (id) => document.querySelector(`#${id}`);
  const page = byId('panelPage');
  if (page === null || window.clawExtras === undefined) return;
  const title = byId('panelPageTitle');
  const sub = byId('panelPageSub');
  const search = byId('panelPageSearch');
  const body = byId('panelPageBody');
  const footer = byId('panelPageFooter');
  let wanted;

  function element(tag, className, text) {
    const created = document.createElement(tag);
    created.className = className;
    if (text !== undefined) created.textContent = text;
    return created;
  }

  function button(label, action, tone) {
    const created = element('button', 'quiet-button', label);
    created.type = 'button';
    if (tone !== undefined) created.dataset.tone = tone;
    created.addEventListener('click', () => {
      window.clawExtras.post(ID, { kind: 'act', action });
    });
    return created;
  }

  function rowOf(row) {
    const line = element('div', 'page-row');
    line.style.paddingInlineStart = `${(row.indent ?? 0) * 14}px`;
    if (row.mark !== undefined) {
      const dot = element('span', 'page-mark');
      dot.dataset.mark = row.mark;
      line.append(dot);
    }
    const opens = row.open !== undefined;
    const copy = element(opens ? 'button' : 'span', 'page-copy');
    if (opens) {
      copy.type = 'button';
      copy.addEventListener('click', () => {
        window.clawExtras.post(ID, { kind: 'act', action: row.open });
        close();
      });
    }
    copy.append(element('span', 'page-title', row.title));
    if (row.detail) copy.append(element('small', '', row.detail));
    line.append(copy);
    if (row.value) line.append(element('span', 'page-value', row.value));
    for (const entry of row.buttons ?? []) {
      line.append(button(entry.label, entry.action, entry.tone));
    }
    return line;
  }

  function filter() {
    const needle = search.value.trim().toLowerCase();
    for (const row of body.querySelectorAll('.page-row')) {
      row.hidden = needle !== '' && !row.textContent.toLowerCase().includes(needle);
    }
  }

  function render(model) {
    title.textContent = model.title;
    sub.textContent = model.sub ?? '';
    search.hidden = model.search === undefined;
    search.placeholder = model.search ?? '';
    search.setAttribute('aria-label', model.search ?? '');
    const nodes = [];
    for (const section of model.sections) {
      if (section.heading) nodes.push(element('h3', 'page-heading', section.heading));
      nodes.push(...section.rows.map(rowOf));
    }
    if (model.note) nodes.push(element('p', 'page-note', model.note));
    body.replaceChildren(...nodes);
    footer.replaceChildren(
      ...(model.footer ?? []).map((entry) => button(entry.label, entry.action, entry.tone)),
    );
    filter();
  }

  function close() {
    wanted = undefined;
    page.hidden = true;
  }

  function open(id) {
    wanted = id;
    search.value = '';
    const menu = byId('workspaceMenuToggle');
    if (menu?.getAttribute('aria-expanded') === 'true') menu.click();
    window.clawExtras.post(ID, { kind: 'open', page: id });
  }

  window.clawExtras.on(ID, (model) => {
    // A late answer for a page the user already left is dropped.
    if (model?.id !== wanted) return;
    const wasHidden = page.hidden;
    render(model);
    page.hidden = false;
    if (wasHidden) byId('panelPageBack').focus();
  });
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('[data-page]');
    if (link !== null && link !== undefined) open(link.dataset.page);
  });
  search.addEventListener('input', filter);
  byId('panelPageBack').addEventListener('click', close);
  page.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
})();
