/* global document, window, CSS */

// The sources and files of saved answers, listed under each one. The host reads them from the
// conversation; this file only creates elements and puts every value in with textContent. A source
// holds no address the webview could follow: clicking it asks the host, which checks and opens it.
(() => {
  const ID = 'answer-attachments';
  const root = document.querySelector('#answerAttachments');
  if (root === null || window.clawExtras === undefined) return;
  const labels = root.dataset;
  const KINDS = new Set(['audio', 'file', 'image', 'video']);
  /** What the last question was about, so the same conversation is not read twice. */
  let asked = '';
  /** The card of an answer that has just finished and has no saved id on screen yet. */
  let finished;

  function element(tag, className, text = '') {
    const created = document.createElement(tag);
    created.className = className;
    created.textContent = text;
    return created;
  }

  function button(className, text, onClick) {
    const created = element('button', className, text);
    created.type = 'button';
    created.addEventListener('click', onClick);
    return created;
  }

  function sourceList(sources) {
    const details = element('details', 'answer-sources');
    const list = element('ul', 'answer-sources-list');
    for (const source of sources) {
      const row = element('li', '');
      const link = button('answer-source', '', () => {
        window.clawExtras.post('answer-rich', { open: source.url });
      });
      link.title = source.url;
      const number = element('bdi', 'answer-source-number', `[${source.index}]`);
      const title = element('bdi', '', source.title);
      const host = element('bdi', 'answer-source-host', source.host);
      link.append(number, title, host);
      row.append(link);
      list.append(row);
    }
    const count = String(labels.sources).replace('{0}', String(sources.length));
    details.append(element('summary', '', count), list);
    return details;
  }

  // Never a lone card: it says what was made, and can be opened and saved.
  function fileCard(file) {
    const card = element('div', 'answer-file');
    const act = (action) => () => {
      window.clawExtras.post(ID, { action, kind: file.kind, id: file.id });
    };
    card.append(
      element('span', 'answer-file-name', labels[file.kind]),
      button('quiet-button', labels.open, act('open')),
      button('quiet-button', labels.save, act('save')),
    );
    return card;
  }

  function draw(message, entry) {
    const card = message.querySelector('.message-card');
    if (card === null) return;
    card.querySelector('.answer-attachments')?.remove();
    const box = element('div', 'answer-attachments');
    box.append(...entry.files.filter((file) => KINDS.has(file.kind)).map(fileCard));
    if (entry.sources.length > 0) box.append(sourceList(entry.sources));
    card.append(box);
  }

  function savedAnswers() {
    return [...document.querySelectorAll('.message-assistant[data-message-id]')];
  }

  function ask(answer) {
    const threadId = window.clawExtras.answersThreadId();
    if (typeof threadId !== 'string') return;
    window.clawExtras.post(ID, answer === undefined ? { threadId } : { threadId, answer });
  }

  function sync() {
    const count = savedAnswers().length;
    if (count === 0) {
      asked = '';
      return;
    }
    const key = `${window.clawExtras.answersThreadId()}:${count}`;
    if (key === asked) return;
    asked = key;
    ask();
  }

  window.addEventListener('message', (event) => {
    const data = event.data;
    if (data?.type === 'result' && typeof data.result?.content === 'string') {
      // The card of this very request: another run may have added cards after it.
      const card = document.querySelector(
        `.message-assistant[data-request-id="${CSS.escape(String(data.requestId))}"]`,
      );
      if (card === null) return;
      finished = card;
      ask(data.result.content);
    } else if (data?.type !== 'extra' && data?.type !== 'streamEvent') {
      // A redrawn history has lost its lists, even when it holds as many answers as before.
      if (data?.type === 'historyLoaded') asked = '';
      sync();
    }
  });

  window.clawExtras.on(ID, (reply) => {
    if (!Array.isArray(reply?.entries)) return;
    const byId = new Map(reply.entries.map((entry) => [entry.messageId, entry]));
    for (const message of savedAnswers()) {
      const entry = byId.get(message.dataset.messageId);
      if (entry !== undefined) draw(message, entry);
    }
    const live = byId.get(reply.live);
    if (live !== undefined && finished?.isConnected === true) draw(finished, live);
  });
})();
