/* global document, window, CSS */
// How long a finished turn took, and which files it changed. The host counts the lines; this file
// only creates elements and puts every value in with textContent.
(() => {
  const ID = 'turn-summary';
  const labels = document.querySelector('#turnSummaryLabels')?.dataset ?? {};
  /** requestId to when its run started; only turns that may write files are kept. */
  const started = new Map();

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function fill(template, ...values) {
    return String(template ?? '').replace(/\{(\d)\}/gu, (_match, index) =>
      String(values[Number(index)] ?? ''),
    );
  }

  function duration(milliseconds) {
    const seconds = Math.max(0, Math.round(milliseconds / 1000));
    if (seconds < 60) return fill(labels.seconds, seconds);
    if (seconds < 3600) return fill(labels.minutes, Math.floor(seconds / 60), seconds % 60);
    return fill(labels.hours, Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60));
  }

  function cardFor(requestId) {
    return document.querySelector(
      `.message-assistant[data-request-id="${CSS.escape(requestId)}"] .message-card`,
    );
  }

  function remember(queue) {
    for (const request of [queue?.active ?? []].flat()) {
      if (request.kind !== 'agent' && request.kind !== 'chat') continue;
      if (Number.isFinite(request.startedAt)) started.set(request.id, request.startedAt);
    }
  }

  function finish(requestId) {
    const startedAt = started.get(requestId);
    if (startedAt === undefined) return;
    started.delete(requestId);
    const actions = cardFor(requestId)?.querySelector('.message-actions');
    if (!actions) return;
    const worked = fill(labels.worked, duration(Date.now() - startedAt));
    actions.prepend(element('span', 'turn-worked', worked));
    window.clawExtras.post(ID, { action: 'summary', requestId });
  }

  function counts(added, removed) {
    const node = element('span', 'turn-counts');
    node.dir = 'ltr';
    if (added > 0) node.append(element('span', 'turn-added', `+${added}`));
    if (removed > 0) node.append(element('span', 'turn-removed', `\u2212${removed}`));
    return node;
  }

  function button(className, label, payload) {
    const node = element('button', className, label);
    node.type = 'button';
    node.addEventListener('click', () => window.clawExtras.post(ID, payload));
    return node;
  }

  function fileRow(file) {
    const row = element('li', 'turn-file');
    const name = element('code', '', file.path);
    name.dir = 'ltr';
    name.title = file.path;
    row.append(name, counts(file.added, file.removed));
    return row;
  }

  function draw({ requestId, files, added, removed, run }) {
    const card = typeof requestId === 'string' ? cardFor(requestId) : null;
    if (!card || !Array.isArray(files) || files.length === 0) return;
    // Review and undo act on the last run only, so an older box keeps only its list.
    for (const stale of document.querySelectorAll('.turn-files-actions')) stale.remove();
    card.querySelector('.turn-files')?.remove();
    // The plain receipt of an edit plan says the same thing without the counts.
    card.querySelector('.change-receipt')?.remove();
    const box = element('section', 'turn-files');
    const header = element('header', 'turn-files-header');
    const title = files.length === 1 ? labels.oneFile : fill(labels.files, files.length);
    header.append(element('strong', '', title), counts(added, removed));
    const list = element('ul', 'turn-files-list');
    list.append(...files.map(fileRow));
    const actions = element('div', 'turn-files-actions');
    actions.append(
      button('turn-review', labels.review, { action: 'review' }),
      // The host undoes only while its record is still the one this box shows.
      button('quiet-button turn-undo', labels.undo, { action: 'undo', run }),
    );
    box.append(header, list, actions);
    card.insertBefore(box, card.querySelector('.message-actions'));
    if (window.clawExtras.following?.() !== false) box.scrollIntoView({ block: 'end' });
  }

  window.clawExtras.on(ID, (reply) => {
    if (reply) draw(reply);
  });

  // chat.js listens first, so the answer is already drawn when a turn ends here.
  window.addEventListener('message', (event) => {
    const data = event.data;
    if (data?.type === 'state') remember(data.state?.generationQueue);
    else if (data?.type === 'historyLoaded' || data?.type === 'accountReset') started.clear();
    else if (data?.type === 'result' || data?.type === 'error') finish(data.requestId ?? '');
    else if (data?.type === 'streamEvent' && data.event?.type === 'STOPPED') {
      finish(data.requestId ?? '');
    }
  });
})();
