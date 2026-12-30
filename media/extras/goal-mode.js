/* global window, document */

(() => {
  const EXTRA = 'goal-mode';
  const MAX_CHECKS = 12;
  const byId = (id) => document.querySelector(`#${id}`);
  const root = byId('goalMode');
  if (root === null || window.clawExtras === undefined) return;

  const toggle = byId('goalToggle');
  const form = byId('goalForm');
  const statement = byId('goalStatement');
  const checks = byId('goalChecks');
  const template = byId('goalCheckTemplate');
  const addCheck = byId('goalAddCheck');
  const refusal = byId('goalRefusal');
  const start = byId('goalStart');
  const live = byId('goalLive');
  const answer = byId('goalAnswer');
  const note = byId('goalAnswerNote');
  const stop = byId('goalStop');
  const close = byId('goalClose');
  const post = (payload) => window.clawExtras.post(EXTRA, payload);

  function refreshCheckButtons() {
    const count = checks.childElementCount;
    addCheck.disabled = count >= MAX_CHECKS;
    for (const button of checks.querySelectorAll('.goal-check-remove')) button.disabled = count < 2;
  }

  function addCheckRow(focus) {
    if (checks.childElementCount >= MAX_CHECKS) return;
    const row = template.content.firstElementChild.cloneNode(true);
    row.querySelector('.goal-check-remove').addEventListener('click', () => {
      row.remove();
      refreshCheckButtons();
      addCheck.focus();
    });
    checks.append(row);
    refreshCheckButtons();
    if (focus) row.querySelector('.goal-check-text').focus();
  }

  function showForm(open) {
    form.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (!open) return;
    if (checks.childElementCount === 0) addCheckRow(false);
    statement.focus();
  }

  function checkItem(check) {
    const item = document.createElement('li');
    const state = document.createElement('span');
    const text = document.createElement('span');
    const met = check.state === 'met';
    item.dataset.state = check.state;
    state.className = 'goal-check-state';
    state.textContent = met ? root.dataset.labelMet : root.dataset.labelOpen;
    text.dir = 'auto';
    text.textContent = check.text;
    item.append(state, text);
    return item;
  }

  function showStatus(status) {
    const ended = status.outcome.startsWith('stop-');
    const waiting = status.outcome === 'waiting';
    const wasWaiting = !answer.hidden;
    showForm(false);
    start.disabled = false;
    toggle.hidden = true;
    live.hidden = false;
    live.dataset.outcome = status.outcome;
    byId('goalLiveStatement').textContent = status.statement;
    byId('goalLiveChecks').replaceChildren(...status.checks.map(checkItem));
    byId('goalLiveUsage').textContent = status.usageText;
    const state = byId('goalLiveState');
    // Written only when it changes, so a screen reader is not told the same thing twice.
    if (state.textContent !== status.stateText) state.textContent = status.stateText;
    answer.hidden = !waiting;
    if (waiting && !wasWaiting) note.value = '';
    stop.hidden = ended;
    close.hidden = !ended;
  }

  function reply(passed) {
    answer.hidden = true;
    post({ type: 'goalModeAnswer', passed, note: note.value });
  }

  // The button lives in the composer's add menu; the form stays above the composer.
  const menu = byId('moreSettings');
  byId('menuTools')?.append(toggle);
  const focusToggle = () => (menu === null ? toggle : menu.querySelector('summary'))?.focus();
  toggle.addEventListener('click', () => {
    if (menu !== null) menu.open = false;
    showForm(form.hidden);
  });
  addCheck.addEventListener('click', () => addCheckRow(true));
  form.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    showForm(false);
    focusToggle();
  });
  // A goal that has ended closes too; a working one is stopped only by its button.
  live.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || close.hidden) return;
    event.preventDefault();
    close.click();
  });
  stop.addEventListener('click', () => post({ type: 'goalModeStop' }));
  byId('goalAnswerYes').addEventListener('click', () => reply(true));
  answer.addEventListener('submit', (event) => {
    event.preventDefault();
    reply(false);
  });
  close.addEventListener('click', () => {
    live.hidden = true;
    toggle.hidden = false;
    focusToggle();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    refusal.textContent = '';
    start.disabled = true;
    const threadId = window.clawExtras.threadId();
    post({
      type: 'goalModeStart',
      statement: statement.value,
      checks: [...checks.children].map((row) => ({
        kind: row.querySelector('.goal-check-kind').value,
        text: row.querySelector('.goal-check-text').value,
      })),
      maxTurns: byId('goalMaxTurns').valueAsNumber,
      maxMinutes: byId('goalMaxMinutes').valueAsNumber,
      maxSpendUsd: byId('goalMaxSpend').valueAsNumber,
      ...(typeof threadId === 'string' ? { threadId } : {}),
    });
  });

  window.clawExtras.on(EXTRA, (message) => {
    if (message?.type === 'goalModeOpen') showForm(true);
    else if (message?.type === 'goalModeStatus') showStatus(message);
    else if (message?.type === 'goalModeRefused') {
      refusal.textContent = message.refusal;
      start.disabled = false;
    }
  });
  // An error the host reports outside this extra must not leave Start disabled.
  window.addEventListener('message', (event) => {
    if (event.data?.type === 'error') start.disabled = false;
  });

  root.hidden = false;
  post({ type: 'goalModeSync' });
})();
