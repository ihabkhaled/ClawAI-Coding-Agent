/* global document, window */

// The context meter. The used total is read from the panel's own token chip and
// never counted again here, so the two cannot show different numbers. The host
// owns the window size and every threshold; this file only draws its answer.
(() => {
  const EXTRA = 'context-meter';
  // A streaming answer changes the total many times a second.
  const MEASURE_DELAY_MS = 250;
  const byId = (id) => document.querySelector(`#${id}`);
  const root = byId('contextMeter');
  const tokenCount = byId('tokenCount');
  const conversation = byId('conversation');
  if (root === null || tokenCount === null || conversation === null) return;

  const bar = byId('contextMeterBar');
  const fill = byId('contextMeterFill');
  const value = byId('contextMeterValue');
  const state = byId('contextMeterState');
  const details = byId('contextMeterDetails');
  const breakdown = byId('contextMeterBreakdown');
  const hint = byId('contextMeterHint');
  const compactButton = byId('contextMeterCompact');
  const encoder = new window.TextEncoder();
  // The meter waits in the composer's add menu, and stands above the composer
  // only when there is something to act on.
  const menuSlot = byId('composerContext');
  const composer = byId('composer');

  let windowKey = '';
  let timer = null;
  const NOTHING = { key: '', threadId: null, usedTokens: 0 };
  let measured = NOTHING;
  let offered = false;

  const threadId = () => window.clawExtras.threadId() ?? null;

  function fillIn(template, ...values) {
    return values.reduce(
      (text, entry, index) => text.replace(`{${String(index)}}`, String(entry)),
      template,
    );
  }

  /** The number the chip leads with; 0 while it has none. */
  function usedTokens() {
    const digits = /^\d+/u.exec(tokenCount.textContent.trim());
    return digits === null ? 0 : Number(digits[0]);
  }

  function textBytes(role) {
    let bytes = 0;
    for (const body of conversation.querySelectorAll(`.message-${role} .message-body`)) {
      if (body.dataset.streamPlaceholder !== 'true') {
        bytes += encoder.encode(body.textContent).length;
      }
    }
    return bytes;
  }

  function measure() {
    timer = null;
    const used = usedTokens();
    if (used === 0 || windowKey === '') {
      measured = NOTHING;
      root.hidden = true;
      return;
    }
    const thread = threadId();
    const messageBytes = textBytes('user');
    const answerBytes = textBytes('assistant');
    const key = JSON.stringify([thread, used, messageBytes, answerBytes, windowKey]);
    if (key === measured.key) return;
    measured = { key, threadId: thread, usedTokens: used };
    window.clawExtras.post(EXTRA, {
      type: 'measure',
      threadId: thread,
      usedTokens: used,
      messageBytes,
      answerBytes,
    });
  }

  function schedule() {
    // Another conversation's numbers must not stay up while this one is measured.
    if (measured.key !== '' && measured.threadId !== threadId()) {
      measured = NOTHING;
      root.hidden = true;
    }
    if (timer === null) timer = window.setTimeout(measure, MEASURE_DELAY_MS);
  }

  function breakdownRow(label, tokens) {
    const row = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = label;
    const count = document.createElement('span');
    count.className = 'context-meter-count';
    count.textContent = String(tokens);
    row.append(name, count);
    return row;
  }

  function renderBreakdown(reading) {
    const rows = reading.breakdown.map((item) =>
      breakdownRow(root.dataset[item.category] ?? '', item.tokens),
    );
    if (rows.length > 0 && reading.reservedTokens !== null) {
      rows.push(breakdownRow(root.dataset.reserved, reading.reservedTokens));
    }
    if (rows.length > 0 && reading.totalTokens !== null) {
      const free = reading.totalTokens - reading.usedTokens - (reading.reservedTokens ?? 0);
      rows.push(breakdownRow(root.dataset.free, Math.max(free, 0)));
    }
    breakdown.replaceChildren(...rows);
    details.hidden = rows.length === 0;
  }

  // The inline offer in the conversation asks the same question; one at a time.
  function renderOffer() {
    const show = offered && threadId() !== null && byId('compactionOffer') === null;
    const text = show ? hint.dataset.hint : '';
    // Written only when it changes, so a screen reader hears it once.
    if (hint.textContent !== text) hint.textContent = text;
    compactButton.hidden = !show;
  }

  function place(urgent) {
    if (menuSlot === null || composer === null) return;
    if (!urgent) menuSlot.append(root);
    else if (root.nextElementSibling !== composer) composer.before(root);
  }

  function renderLevel(reading) {
    const known = reading.totalTokens !== null;
    const stateText = known ? (root.dataset[reading.state] ?? '') : '';
    const text = known
      ? fillIn(root.dataset.used, reading.usedTokens, reading.totalTokens)
      : reading.gap === 'automatic'
        ? root.dataset.gapAutomatic
        : root.dataset.gapUnreported;
    root.dataset.state = reading.state;
    value.textContent = text;
    state.textContent = stateText;
    state.hidden = stateText === '';
    bar.hidden = !known;
    if (!known) return;
    bar.setAttribute('aria-valuemax', String(reading.totalTokens));
    bar.setAttribute('aria-valuenow', String(Math.min(reading.usedTokens, reading.totalTokens)));
    bar.setAttribute('aria-valuetext', stateText === '' ? text : `${text}. ${stateText}`);
    fill.style.inlineSize = `${String(reading.percent)}%`;
  }

  function renderReading(reading) {
    // A late answer about another conversation or an older total.
    if (reading.threadId !== measured.threadId || reading.usedTokens !== measured.usedTokens) {
      return;
    }
    renderLevel(reading);
    renderBreakdown(reading);
    offered = reading.offerCompaction;
    renderOffer();
    place(reading.state === 'tight' || reading.state === 'over' || reading.offerCompaction);
    root.hidden = false;
  }

  window.clawExtras.on(EXTRA, (payload) => {
    if (payload?.type === 'window') {
      windowKey = `${String(payload.totalTokens)}:${String(payload.gap)}`;
      schedule();
    } else if (payload?.type === 'reading') {
      renderReading(payload);
    } else if (payload?.type === 'compactEnded') {
      compactButton.disabled = false;
    }
  });

  compactButton.addEventListener('click', () => {
    const thread = threadId();
    if (thread === null || thread !== measured.threadId) return;
    compactButton.disabled = true;
    window.clawExtras.post(EXTRA, { type: 'compact', threadId: thread });
  });

  new window.MutationObserver(schedule).observe(tokenCount, {
    characterData: true,
    childList: true,
    subtree: true,
  });
  new window.MutationObserver(renderOffer).observe(conversation, { childList: true });
})();
