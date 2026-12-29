/* global document, window, CSS */
// The agent's task list as a checklist inside the answer of the request that set
// it, and nowhere else; a finished turn keeps its last drawing.
(() => {
  const ID = 'plan-checklist';
  const labels = document.querySelector('#planChecklistLabels')?.dataset ?? {};
  const MARKS = { done: '\u2713', 'in-progress': '\u25d0', pending: '\u25cb', blocked: '!' };
  const NAMES = {
    done: 'done',
    'in-progress': 'inProgress',
    pending: 'pending',
    blocked: 'blocked',
  };
  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function item({ title, status }) {
    const state = Object.hasOwn(MARKS, status) ? status : 'pending';
    const row = element('li', 'plan-item');
    row.dataset.state = state;
    const mark = element('span', 'plan-mark', MARKS[state]);
    mark.setAttribute('aria-hidden', 'true');
    const text = element('span', 'plan-title', String(title ?? ''));
    text.dir = 'auto';
    row.append(mark, element('span', 'sr-only', labels[NAMES[state]] ?? ''), text);
    return row;
  }

  function draw(requestId, tasks) {
    const card = document.querySelector(
      `.message-assistant[data-request-id="${CSS.escape(requestId)}"] .message-card`,
    );
    if (!card) return;
    card.querySelector('.plan-checklist')?.remove();
    if (tasks.length === 0) return;
    const done = tasks.filter((task) => task.status === 'done').length;
    const title = String(labels.title ?? '')
      .replace('{0}', String(done))
      .replace('{1}', String(tasks.length));
    const box = element('section', 'plan-checklist');
    const list = element('ul', 'plan-list');
    list.append(...tasks.map(item));
    box.append(element('strong', 'plan-heading', title), list);
    card.insertBefore(box, card.querySelector('.request-activity, .message-body'));
  }

  window.clawExtras.on(ID, (payload) => {
    if (typeof payload?.requestId !== 'string' || !Array.isArray(payload.tasks)) return;
    draw(payload.requestId, payload.tasks);
  });
})();
