/* global document, window */

// "Branch from here" on saved answers, and the links between a branch and its original.
(() => {
  const EXTRA = 'conversation-branch';
  const root = document.querySelector('#conversationBranch');
  if (root === null || window.clawExtras === undefined) return;
  const labels = root.dataset;
  /** The conversation the links were asked for. */
  let asked;

  function element(tag, className, text) {
    const created = document.createElement(tag);
    created.className = className;
    created.textContent = text;
    return created;
  }

  // chat.js calls this for every saved answer it draws.
  window.clawExtras.renderTurnActions = (actions, messageId) => {
    if (typeof messageId !== 'string' || messageId.length === 0) return;
    const button = element('button', 'message-action', labels.branch);
    button.type = 'button';
    button.title = labels.branchHint;
    button.dataset.action = 'branch';
    button.addEventListener('click', () => {
      const threadId = window.clawExtras.threadId();
      if (typeof threadId === 'string') {
        window.clawExtras.post(EXTRA, { type: 'branch', threadId, messageId });
      }
    });
    actions.append(button);
  };

  function linkButton(link) {
    const button = element('button', 'quiet-button conversation-branch-link', link.label);
    button.type = 'button';
    button.dir = 'auto';
    button.addEventListener('click', () => {
      window.clawExtras.post(EXTRA, { type: 'open', threadId: link.threadId });
    });
    return button;
  }

  function row(label, links) {
    const group = element('div', 'conversation-branch-row', '');
    group.append(element('span', 'conversation-branch-label', label), ...links.map(linkButton));
    return group;
  }

  function render(message) {
    const rows = [];
    if (message.parent !== undefined) rows.push(row(labels.parent, [message.parent]));
    else if (message.parentDeleted) rows.push(row(labels.parentDeleted, []));
    if (message.branches.length > 0) rows.push(row(labels.branches, message.branches));
    root.replaceChildren(...rows);
    root.hidden = rows.length === 0;
  }

  function sync() {
    const threadId = window.clawExtras.threadId();
    if (threadId === asked) return;
    asked = threadId;
    root.hidden = true;
    root.replaceChildren();
    if (typeof threadId === 'string') window.clawExtras.post(EXTRA, { type: 'links', threadId });
  }

  window.clawExtras.on(EXTRA, (message) => {
    if (message.threadId !== window.clawExtras.threadId()) return;
    if (message.type === 'links') render(message);
    else if (message.type === 'branched') {
      asked = undefined;
      sync();
    }
  });

  // chat.js listens first, so the conversation it holds is already the new one here.
  window.addEventListener('message', (event) => {
    if (event.data?.type === 'session' || event.data?.type === 'accountReset') sync();
  });
  sync();
})();
