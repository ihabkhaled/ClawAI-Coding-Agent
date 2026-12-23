/* global document, window */
// The changes of the edit waiting for approval, each with its own accept and
// reject. File text and paths are untrusted: they only ever go in as text.
(() => {
  const section = document.querySelector('#hunkReview');
  const actions = document.querySelector('#approvalPanel .approval-actions');
  if (!section || !actions || !window.clawExtras) return;
  // The approval is a modal dialog that covers the page, so the list lives in it.
  actions.before(section);

  const list = section.querySelector('#hunkReviewList');
  const summary = section.querySelector('#hunkReviewSummary');
  const acceptAll = section.querySelector('#hunkReviewAcceptAll');
  const rejectAll = section.querySelector('#hunkReviewRejectAll');
  let reviewId = null;
  let approvalActive = false;

  function post(payload) {
    window.clawExtras.post('hunk-review', payload);
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function show() {
    const visible = approvalActive && reviewId !== null && list.childElementCount > 0;
    section.hidden = !visible;
    acceptAll.hidden = !visible;
    rejectAll.hidden = !visible;
  }

  function decisionButton(change, headingId, accepted) {
    const label = accepted ? section.dataset.accept : section.dataset.reject;
    const button = element('button', 'quiet-button hunk-review-decision', label);
    button.type = 'button';
    button.dataset.accepted = String(accepted);
    button.setAttribute('aria-describedby', headingId);
    button.addEventListener('click', () => {
      post({ type: 'decide', reviewId, changeId: change.id, accepted });
    });
    return button;
  }

  function changeItem(change, index) {
    const item = element('li', 'hunk-review-item');
    item.dataset.changeId = change.id;
    const heading = element('div', 'hunk-review-item-heading');
    const name = element('span', 'hunk-review-name');
    name.id = `hunkReviewItem${String(index)}`;
    const path = element('bdi', 'hunk-review-path', change.path);
    path.dir = 'ltr';
    const counts = element('bdi', 'hunk-review-counts', change.counts);
    counts.dir = 'ltr';
    name.append(path, ' ', element('span', 'hunk-review-label', change.label), ' ', counts);
    const buttons = element('span', 'hunk-review-buttons');
    buttons.append(decisionButton(change, name.id, true), decisionButton(change, name.id, false));
    heading.append(name, buttons);
    item.append(heading);
    if (change.lines.length > 0) {
      const code = element('pre', 'hunk-review-code');
      code.dir = 'ltr';
      for (const line of change.lines) {
        const kind = line.sign === '+' ? 'hunk-review-added' : 'hunk-review-removed';
        code.append(element('span', kind, `${line.sign} ${line.text}\n`));
      }
      item.append(code);
    }
    if (change.truncated) {
      item.append(element('p', 'hunk-review-hint', section.dataset.truncated));
    }
    return item;
  }

  function showDecisions(message) {
    const rejected = new Set(message.rejectedIds);
    summary.textContent = message.summary;
    for (const item of list.children) {
      const isRejected = rejected.has(item.dataset.changeId);
      item.dataset.rejected = String(isRejected);
      for (const button of item.querySelectorAll('.hunk-review-decision')) {
        const pressed = (button.dataset.accepted === 'true') !== isRejected;
        button.setAttribute('aria-pressed', String(pressed));
      }
    }
  }

  function clear() {
    reviewId = null;
    list.replaceChildren();
    summary.textContent = '';
  }

  acceptAll.addEventListener('click', () => {
    post({ type: 'decideAll', reviewId, accepted: true });
  });
  rejectAll.addEventListener('click', () => {
    post({ type: 'decideAll', reviewId, accepted: false });
  });

  window.clawExtras.on('hunk-review', (message) => {
    if (message.type === 'approval') {
      const opened = message.active && !approvalActive;
      approvalActive = message.active;
      // A panel opened in the middle of a review never heard it start.
      if (opened && reviewId === null) post({ type: 'sync' });
    } else if (message.type === 'opened') {
      reviewId = message.reviewId;
      list.replaceChildren(...message.changes.map(changeItem));
      showDecisions(message);
    } else if (message.type === 'decided' && message.reviewId === reviewId) {
      showDecisions(message);
    } else if (message.type === 'closed') {
      clear();
    }
    show();
  });
})();
