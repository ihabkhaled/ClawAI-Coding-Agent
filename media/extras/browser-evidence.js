/* global document, window */

// The browser evidence report: steps, screenshots, errors and the user's
// comments. Everything a page produced is written with textContent only.
(() => {
  const EXTRA = 'browser-evidence';
  const root = document.querySelector('#browserEvidence');
  if (root === null || window.clawExtras === undefined) return;

  const byId = (id) => document.querySelector(`#${id}`);
  const labels = root.dataset;
  const summary = byId('browserEvidenceSummary');
  const steps = byId('browserEvidenceSteps');
  const status = byId('browserEvidenceStatus');
  const lists = {
    console: byId('browserEvidenceConsole'),
    network: byId('browserEvidenceNetwork'),
    comments: byId('browserEvidenceComments'),
  };

  let report = null;
  let shownThread;
  // Kept outside the DOM so a report that updates mid-run does not lose them.
  const drafts = new Map();
  const images = new Map();
  let pending = null;

  const fill = (label, ...values) =>
    label.replace(/\{(\d)\}/gu, (match, index) => String(values[Number(index)] ?? match));

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(className, text, onClick) {
    const node = element('button', className, text);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  function commentForm(key, target, label) {
    const form = element('form', 'browser-evidence-comment');
    const field = element('textarea');
    field.id = `browserEvidenceComment-${key}`;
    field.rows = 2;
    field.maxLength = 2000;
    field.value = drafts.get(key);
    field.setAttribute('aria-label', `${label}: ${labels.labelCommentField}`);
    field.placeholder = labels.labelCommentField;
    const send = element('button', 'browser-evidence-send', labels.labelSend);
    send.type = 'submit';
    const sync = () => {
      send.disabled = pending !== null || field.value.trim().length === 0;
    };
    field.addEventListener('input', () => {
      drafts.set(key, field.value);
      sync();
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = field.value.trim();
      if (text.length === 0 || pending !== null) return;
      pending = key;
      status.textContent = '';
      sync();
      window.clawExtras.post(EXTRA, { kind: 'comment', reportId: report.reportId, target, text });
    });
    sync();
    form.append(field, send);
    return form;
  }

  function commentControls(key, target, label) {
    const box = element('div', 'browser-evidence-comment-box');
    const open = drafts.has(key);
    const toggle = button('text-button', label, () => {
      if (drafts.has(key)) drafts.delete(key);
      else drafts.set(key, '');
      render();
      (byId(`browserEvidenceComment-${key}`) ?? byId(toggle.id))?.focus();
    });
    toggle.id = `browserEvidenceToggle-${key}`;
    toggle.setAttribute('aria-expanded', String(open));
    box.append(toggle);
    if (open) box.append(commentForm(key, target, label));
    return box;
  }

  function screenshot(step, index) {
    const id = step.screenshotId;
    const box = element('div', 'browser-evidence-shot');
    const isOpen = images.has(id);
    const toggle = button('text-button', isOpen ? labels.labelHide : labels.labelShow, () => {
      if (images.has(id)) images.delete(id);
      else {
        images.set(id, undefined);
        window.clawExtras.post(EXTRA, {
          kind: 'image',
          reportId: report.reportId,
          screenshotId: id,
        });
      }
      render();
      byId(toggle.id)?.focus();
    });
    toggle.id = `browserEvidenceShot-${id}`;
    toggle.setAttribute('aria-expanded', String(isOpen));
    box.append(toggle);
    const source = images.get(id);
    if (source === null) box.append(element('p', '', labels.labelGone));
    else if (source !== undefined) {
      const image = element('img');
      image.src = source;
      image.alt = fill(labels.labelAlt, index + 1);
      box.append(
        image,
        commentControls(
          `shot-${id}`,
          { kind: 'screenshot', screenshotId: id },
          labels.labelCommentScreenshot,
        ),
      );
    }
    return box;
  }

  function stepItem(step, index) {
    const item = element('li', 'browser-evidence-step');
    item.append(element('span', 'browser-evidence-step-label', step.label));
    if (step.consoleFailureCount + step.networkFailureCount > 0) {
      item.append(
        element(
          'p',
          'browser-evidence-problem',
          fill(labels.labelErrors, step.consoleFailureCount, step.networkFailureCount),
        ),
      );
    }
    if (step.failureText !== undefined) {
      item.append(
        element('p', 'browser-evidence-problem', fill(labels.labelFailed, step.failureText)),
      );
    }
    if (step.screenshotId !== undefined) item.append(screenshot(step, index));
    item.append(
      commentControls(
        `step-${step.stepId}`,
        { kind: 'step', stepId: step.stepId },
        labels.labelCommentStep,
      ),
    );
    return item;
  }

  function fillList(section, lines) {
    section.hidden = lines.length === 0;
    section.querySelector('ul').replaceChildren(...lines.map((line) => element('li', '', line)));
  }

  function render() {
    root.hidden = report === null;
    if (report === null) return;
    summary.textContent = report.summaryLabel;
    steps.replaceChildren(...report.steps.map(stepItem));
    fillList(
      lists.console,
      report.consoleLines.map((line) => line.label),
    );
    fillList(
      lists.network,
      report.networkLines.map((line) => line.label),
    );
    fillList(
      lists.comments,
      report.comments.map((comment) => `${comment.targetLabel}: ${comment.text}`),
    );
  }

  function show(next) {
    if (report?.reportId !== next?.reportId) {
      drafts.clear();
      images.clear();
      pending = null;
      status.textContent = '';
      // A new report is shown open; folding it is remembered until the next one.
      root.open = true;
    }
    report = next;
    render();
  }

  function settleComment(text, sent) {
    if (pending === null) {
      status.textContent = text;
      return;
    }
    if (sent) drafts.delete(pending);
    pending = null;
    status.textContent = text;
    render();
  }

  window.clawExtras.on(EXTRA, (message) => {
    if (message?.kind === 'report') {
      if (message.threadId === window.clawExtras.threadId()) show(message.report);
    } else if (message?.kind === 'image') {
      if (report?.reportId !== message.reportId || !images.has(message.screenshotId)) return;
      images.set(message.screenshotId, message.source);
      render();
    } else if (message?.kind === 'comment-sent') settleComment(labels.labelSent, true);
    else if (message?.kind === 'comment-failed') settleComment(message.message, false);
  });

  // chat.js reads the same message first, so threadId() is already the new one.
  window.addEventListener('message', (event) => {
    if (event.data?.type === 'accountReset') {
      shownThread = undefined;
      show(null);
      return;
    }
    if (event.data?.type !== 'session') return;
    const threadId = window.clawExtras.threadId();
    if (threadId === shownThread) return;
    shownThread = threadId;
    show(null);
    if (threadId !== undefined) window.clawExtras.post(EXTRA, { kind: 'open', threadId });
  });
})();
