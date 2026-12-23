/* global document, window */

// One suggested next message. It is only ever put into the message box: the
// user reads it and sends it, or does not.
(() => {
  const EXTRA = 'next-prompt';
  // The panel has no event for "another conversation was opened here".
  const CHECK_MS = 500;
  const byId = (id) => document.querySelector(`#${id}`);
  const root = byId('nextPrompt');
  const text = byId('nextPromptText');
  const useButton = byId('nextPromptUse');
  const dismissButton = byId('nextPromptDismiss');
  const prompt = byId('prompt');
  if (root === null || prompt === null) return;

  let askedThread = null;
  let shown = null;
  let timer = null;

  const threadId = () => window.clawExtras.threadId() ?? null;

  function hide() {
    if (timer !== null) window.clearInterval(timer);
    timer = null;
    shown = null;
    root.hidden = true;
    text.textContent = '';
  }

  /** Hides a suggestion whose conversation or empty message box is gone. */
  function stillFits() {
    if (shown === null) return false;
    if (shown.threadId === threadId() && prompt.value === '') return true;
    hide();
    return false;
  }

  function stopAsking() {
    if (askedThread === null) return;
    window.clawExtras.post(EXTRA, { type: 'drop', threadId: askedThread });
    askedThread = null;
  }

  function ask() {
    hide();
    const thread = threadId();
    if (thread === null || prompt.value !== '' || document.visibilityState === 'hidden') return;
    askedThread = thread;
    window.clawExtras.post(EXTRA, { type: 'want', threadId: thread });
  }

  function show(payload) {
    if (askedThread === null || payload.threadId !== askedThread) return;
    askedThread = null;
    if (typeof payload.text !== 'string') return;
    hide();
    shown = { threadId: payload.threadId, text: payload.text };
    if (!stillFits()) return;
    // Shown first, so the status region is announced when its text arrives.
    root.hidden = false;
    text.textContent = payload.text;
    timer = window.setInterval(stillFits, CHECK_MS);
  }

  function accept() {
    if (!stillFits()) return false;
    const suggestion = shown.text;
    hide();
    prompt.value = suggestion;
    prompt.setSelectionRange(suggestion.length, suggestion.length);
    prompt.dispatchEvent(new window.Event('input', { bubbles: true }));
    prompt.focus();
    return true;
  }

  window.clawExtras.on(EXTRA, (payload) => {
    if (payload?.type === 'finished') {
      ask();
    } else if (payload?.type === 'suggestion') {
      show(payload);
    } else if (payload?.type === 'clear') {
      askedThread = null;
      hide();
    }
  });

  prompt.addEventListener('input', () => {
    stopAsking();
    hide();
  });

  prompt.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'Tab') {
      // With nothing to accept, Tab moves the focus as usual.
      if (accept()) event.preventDefault();
    } else if (event.key === 'Escape' && stillFits()) {
      event.preventDefault();
      hide();
    }
  });

  useButton.addEventListener('click', accept);
  dismissButton.addEventListener('click', () => {
    hide();
    prompt.focus();
  });
})();
