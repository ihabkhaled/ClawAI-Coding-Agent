/* global document, window */

// The permission mode button, its menu and Shift+Tab. The hidden select stays the one value:
// choosing here sets it and fires `change`, so chat.js keeps every rule about what is sent.
(() => {
  const byId = (id) => document.querySelector(`#${id}`);
  const select = byId('permissionMode');
  const button = byId('modeButton');
  const label = byId('modeButtonLabel');
  const menu = byId('modeMenu');
  const prompt = byId('prompt');
  const announcer = byId('announcer');
  if (select === null || button === null || menu === null || prompt === null) return;
  const options = [...menu.querySelectorAll('.mode-option')];

  // Shift+Tab never reaches Auto or Bypass, which warn first. Strict is left alone, so a
  // keyboard user tabbing backwards cannot loosen it by accident.
  const CYCLE = {
    ASK: 'AUTO_EDIT',
    AUTO_EDIT: 'PLAN',
    PLAN: 'ASK',
    AUTONOMOUS_SCOPED: 'ASK',
    BYPASS_PERMISSIONS: 'ASK',
  };

  function sync() {
    const chosen = select.options[select.selectedIndex];
    label.textContent = chosen === undefined ? '' : chosen.textContent;
    button.dataset.mode = select.value;
    for (const option of options) {
      option.setAttribute('aria-checked', String(option.dataset.mode === select.value));
    }
  }

  function close(returnFocus) {
    if (menu.hidden) return;
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (returnFocus) button.focus();
  }

  function open() {
    sync();
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    (options.find((option) => option.dataset.mode === select.value) ?? options[0]).focus();
  }

  function choose(mode) {
    select.value = mode;
    select.dispatchEvent(new window.Event('change'));
    sync();
  }

  button.addEventListener('click', () => {
    if (menu.hidden) open();
    else close(true);
  });

  for (const option of options) {
    option.addEventListener('click', () => {
      close(true);
      choose(option.dataset.mode);
    });
  }

  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const at = options.indexOf(document.activeElement);
    options[(at + step + options.length) % options.length].focus();
  });

  prompt.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || !event.shiftKey || event.defaultPrevented) return;
    if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    const next = CYCLE[select.value];
    if (next === undefined) return;
    event.preventDefault();
    choose(next);
    if (announcer !== null) announcer.textContent = label.textContent;
  });

  document.addEventListener('pointerdown', (event) => {
    if (!menu.contains(event.target) && !button.contains(event.target)) close(false);
  });

  // The add menu opens short every time.
  const addMenu = byId('moreSettings');
  const moreOptions = byId('moreOptions');
  addMenu?.addEventListener('toggle', () => {
    if (!addMenu.open && moreOptions !== null) moreOptions.open = false;
  });

  // The ring mirrors the context meter, which stays the one place that measures.
  const meter = byId('contextMeter');
  const ring = byId('contextRing');
  const ringValue = byId('contextRingValue');
  const contextPanel = byId('contextPanel');
  const contextSlot = byId('composerContext');

  function closeContext(returnFocus) {
    if (contextPanel === null || contextPanel.hidden) return;
    contextPanel.hidden = true;
    ring.setAttribute('aria-expanded', 'false');
    if (returnFocus) ring.focus();
  }

  function syncRing() {
    const bar = meter.querySelector('#contextMeterBar');
    const max = Number(bar.getAttribute('aria-valuemax'));
    const known = !bar.hidden && max > 0;
    const percent = known ? Math.round((Number(bar.getAttribute('aria-valuenow')) / max) * 100) : 0;
    ring.hidden = meter.hidden;
    ring.dataset.state = meter.dataset.state ?? 'unknown';
    ring.style.setProperty('--ring-share', `${String(percent)}%`);
    ringValue.textContent = known ? `${String(percent)}%` : '?';
    if (meter.hidden) closeContext(false);
  }

  if (meter !== null && ring !== null && contextPanel !== null && contextSlot !== null) {
    new window.MutationObserver(syncRing).observe(meter, { attributes: true, subtree: true });
    syncRing();
    ring.addEventListener('click', () => {
      if (!contextPanel.hidden) {
        closeContext(true);
        return;
      }
      close(false);
      const details = meter.querySelector('#contextMeterDetails');
      details.open = true;
      // Nearly full, the meter stands above the composer instead: go to it.
      if (!contextSlot.contains(meter)) {
        details.querySelector('summary').focus();
        return;
      }
      contextPanel.hidden = false;
      ring.setAttribute('aria-expanded', 'true');
      details.querySelector('summary').focus();
    });
    // On the ring too: with no breakdown to focus, focus stays there.
    for (const holder of [contextPanel, ring]) {
      holder.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || contextPanel.hidden) return;
        event.preventDefault();
        event.stopPropagation();
        closeContext(true);
      });
    }
    document.addEventListener('pointerdown', (event) => {
      if (!contextPanel.contains(event.target) && !ring.contains(event.target)) closeContext(false);
    });
  }

  // The count and its list mirror the run deck chat.js draws, so there is one source.
  const agentsToggle = byId('agentsToggle');
  const agentsPanel = byId('agentsPanel');
  const activeRuns = byId('activeRunList');
  const waitingRuns = byId('waitingRunList');
  let listed = '';
  // Runs that left the two lists while this panel was open, newest first.
  const finished = [];
  let seen = [];

  function textOf(item, selector) {
    return item.querySelector(selector)?.textContent ?? '';
  }

  function element(tag, className, text) {
    const created = document.createElement(tag);
    created.className = className;
    created.textContent = text;
    return created;
  }

  function runRows() {
    return {
      running: [...activeRuns.children].map((item) => ({
        id: item.dataset.requestId,
        name: textOf(item, '.run-model'),
        detail: [textOf(item, '.run-phase'), textOf(item, '.run-prompt')].join(' \u00b7 '),
        stop: true,
      })),
      waiting: [...waitingRuns.children].map((item) => ({
        name: textOf(item, 'strong'),
        detail: textOf(item, '.waiting-reason'),
        stop: false,
      })),
    };
  }

  function renderAgents(rows) {
    const nodes = [];
    for (const [heading, runs] of [
      [agentsToggle.dataset.running, rows.running],
      [agentsToggle.dataset.waiting, rows.waiting],
      [agentsToggle.dataset.done, finished],
    ]) {
      if (runs.length === 0) continue;
      nodes.push(element('p', 'composer-pop-heading', heading));
      for (const run of runs) {
        const row = element('div', 'agent-row', '');
        const copy = element('span', 'agent-copy', '');
        copy.append(element('strong', '', run.name), element('small', '', run.detail));
        row.append(copy);
        if (run.stop) {
          const stop = element('button', 'quiet-button', agentsToggle.dataset.stop);
          stop.type = 'button';
          // Looked up at click time: the deck replaces its buttons on every state.
          stop.addEventListener('click', () =>
            activeRuns.querySelector(`[data-request-id="${run.id}"] .run-cancel`)?.click(),
          );
          row.append(stop);
        }
        nodes.push(row);
      }
    }
    const open = element('button', 'quiet-button agents-open', agentsToggle.dataset.open);
    open.type = 'button';
    open.addEventListener('click', () => {
      window.clawExtras.post('composer-bar', { kind: 'openAgents' });
      closeAgents(true);
    });
    agentsPanel.replaceChildren(...nodes, open);
  }

  function closeAgents(returnFocus) {
    if (agentsPanel.hidden) return;
    agentsPanel.hidden = true;
    agentsToggle.setAttribute('aria-expanded', 'false');
    if (returnFocus) agentsToggle.focus();
  }

  function syncAgents() {
    const rows = runRows();
    for (const run of seen) {
      if (rows.running.every((row) => row.id !== run.id)) {
        finished.unshift({ name: run.name, detail: run.detail, stop: false });
        finished.length = Math.min(finished.length, 5);
      }
    }
    seen = rows.running;
    const count = rows.running.length;
    const { dataset } = agentsToggle;
    const text =
      count === 0
        ? dataset.none
        : count === 1
          ? dataset.one
          : dataset.many.replace('{0}', String(count));
    if (agentsToggle.textContent !== text) agentsToggle.textContent = text;
    agentsToggle.dataset.busy = String(count > 0);
    // Redrawn only when a row changes, so a streamed token does not take focus from Stop.
    const signature = JSON.stringify(
      [rows, finished],
      ['running', 'waiting', 'id', 'name', 'detail'],
    );
    if (signature !== listed) {
      listed = signature;
      renderAgents(rows);
    }
  }

  if (
    agentsToggle !== null &&
    agentsPanel !== null &&
    activeRuns !== null &&
    waitingRuns !== null
  ) {
    const observer = new window.MutationObserver(syncAgents);
    for (const list of [activeRuns, waitingRuns]) {
      observer.observe(list, { childList: true, subtree: true, characterData: true });
    }
    syncAgents();
    agentsToggle.addEventListener('click', () => {
      if (!agentsPanel.hidden) {
        closeAgents(true);
        return;
      }
      close(false);
      renderAgents(runRows());
      agentsPanel.hidden = false;
      agentsToggle.setAttribute('aria-expanded', 'true');
    });
    agentsPanel.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeAgents(true);
    });
    document.addEventListener('pointerdown', (event) => {
      if (!agentsPanel.contains(event.target) && !agentsToggle.contains(event.target)) {
        closeAgents(false);
      }
    });
  }

  // chat.js writes the select while it renders; this listener is registered after its own.
  window.addEventListener('message', sync);
  select.addEventListener('change', sync);
  sync();
  // A suggestion only fills the message box; nothing is sent until the user sends it.
  for (const suggestion of document.querySelectorAll('.empty-suggestion')) {
    suggestion.addEventListener('click', () => {
      prompt.value = suggestion.textContent;
      prompt.dispatchEvent(new window.Event('input', { bubbles: true }));
      prompt.focus();
    });
  }
})();
