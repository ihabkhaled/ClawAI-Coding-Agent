/* prompt-improver: rewrites the draft in the message box. It never submits the form. */
/* global document, window */

(() => {
  const EXTRA = 'prompt-improver';
  const byId = (id) => document.querySelector(`#${id}`);
  const root = byId('promptImprover');
  const prompt = byId('prompt');
  const send = byId('sendButton');
  const voice = byId('voiceButton');
  if ([root, prompt, send, voice].includes(null) || window.clawExtras === undefined) return;

  const start = byId('promptImproverStart');
  const status = byId('promptImproverStatus');
  const cancel = byId('promptImproverCancel');
  const swap = byId('promptImproverSwap');
  const labels = root.dataset;
  /** The question in flight and the exact draft it was asked about. */
  let pending = null;
  /** The text the swap button puts in the box; the box's text takes its place, so neither is lost. */
  let other = null;
  let otherIsOriginal = false;

  const boxIsEmpty = () => prompt.value.trim().length === 0;

  // Send is disabled for an empty box, while signed out and while files are read: the same rule here.
  function refresh() {
    start.disabled = pending !== null || send.disabled;
  }

  function show(text) {
    const hadFocus = root.contains(document.activeElement);
    root.hidden = text === '';
    status.textContent = text;
    start.dataset.busy = String(pending !== null);
    cancel.hidden = pending === null;
    swap.hidden = other === null;
    swap.textContent = otherIsOriginal ? labels.undo : labels.use;
    refresh();
    if (pending !== null) cancel.focus();
    else if (hadFocus) prompt.focus();
  }

  // The input event lets chat.js resize the box and update Send, as for typing.
  function replaceText(text) {
    prompt.value = text;
    prompt.setSelectionRange(text.length, text.length);
    prompt.dispatchEvent(new window.Event('input', { bubbles: true }));
  }

  function stop(text) {
    if (pending !== null) {
      window.clawExtras.post(EXTRA, { type: 'cancel', requestId: pending.requestId });
    }
    pending = null;
    show(text);
  }

  // An empty box means the message was sent or the account changed: the old text must not return.
  function forgetWhenEmpty() {
    if (!boxIsEmpty() || root.hidden) return;
    other = null;
    stop('');
  }

  start.addEventListener('click', () => {
    if (pending !== null || boxIsEmpty()) return;
    // Dictation would go on writing over the rewrite.
    if (voice.getAttribute('aria-pressed') === 'true') voice.click();
    other = null;
    const draft = prompt.value;
    if (prompt.maxLength > 0 && draft.length > prompt.maxLength) {
      show(labels.tooLong);
      return;
    }
    pending = { requestId: window.crypto.randomUUID(), draft };
    window.clawExtras.post(EXTRA, { type: 'improve', ...pending });
    show(labels.working);
  });

  cancel.addEventListener('click', () => stop(labels.stopped));

  swap.addEventListener('click', () => {
    forgetWhenEmpty();
    if (other === null) return;
    const shown = prompt.value;
    replaceText(other);
    other = shown;
    otherIsOriginal = !otherIsOriginal;
    show(otherIsOriginal ? labels.done : labels.restored);
  });

  window.clawExtras.on(EXTRA, (message) => {
    if (pending === null || message?.requestId !== pending.requestId) return;
    const { draft } = pending;
    pending = null;
    if (message.type !== 'improved') {
      show(message.message);
      return;
    }
    if (boxIsEmpty()) {
      show('');
      return;
    }
    otherIsOriginal = prompt.value === draft;
    other = otherIsOriginal ? draft : message.text;
    if (otherIsOriginal) replaceText(message.text);
    show(otherIsOriginal ? labels.done : labels.edited);
  });

  prompt.addEventListener('input', () => {
    // A finished message with nothing to undo goes away at the next keystroke.
    if (pending === null && other === null && !root.hidden) show('');
  });
  // chat.js empties the box itself on send and on an account change, without an input event.
  new window.MutationObserver(() => {
    forgetWhenEmpty();
    refresh();
  }).observe(send, { attributes: true, attributeFilter: ['disabled'] });
  window.addEventListener('message', forgetWhenEmpty);

  // It waits under the add menu's "More options", not on the composer row.
  const slot = byId('focusToggle');
  if (slot === null) voice.after(start);
  else slot.before(start);
  refresh();
})();
