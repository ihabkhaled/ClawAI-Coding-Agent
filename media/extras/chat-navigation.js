/* global CSS, Highlight, MutationObserver, NodeFilter, document, navigator, window */

// Find, pin, quote, code block buttons and bookmarks. The host keeps the pins (on the server) and
// the bookmarks (ids only, per account); this file draws the controls. Every piece of conversation
// text is read from, or written to, the page with textContent only; no markup is ever built.
(() => {
  const EXTRA = 'chat-navigation';
  const MAX_MATCHES = 500;
  const MAX_QUERY = 200;
  const MAX_QUOTE = 4000;
  const MAX_CODE = 200_000;
  const MAX_INFO = 200;
  const MAX_BLOCKS = 20;
  const MAX_PENDING = 50;
  const FIND_DELAY_MS = 150;
  const SETTLE_MS = 200;
  const JUMP_WAIT_MS = 10_000;
  const FLASH_MS = 2000;
  const NAME_LENGTH = 80;
  const byId = (id) => document.querySelector(`#${id}`);
  const root = byId('chatNav');
  const conversation = byId('conversation');
  const prompt = byId('prompt');
  if (root === null || conversation === null || prompt === null) return;

  const labels = root.dataset;
  const findButton = byId('chatNavFind');
  const pinButton = byId('chatNavPin');
  const quoteButton = byId('chatNavQuote');
  const bookmarksButton = byId('chatNavBookmarks');
  const findBar = byId('chatNavFindBar');
  const findInput = byId('chatNavFindInput');
  const findCount = byId('chatNavFindCount');
  const bookmarkList = byId('chatNavBookmarkList');
  const bookmarkItems = byId('chatNavBookmarkItems');
  const noBookmarks = byId('chatNavNoBookmarks');
  const announcer = byId('chatNavAnnouncer');
  const historySelect = byId('historySelect');
  // The four tools live in the composer's add menu; find and bookmarks open above the composer.
  const menu = byId('moreSettings');
  const toolbar = findButton.parentElement;
  byId('menuTools')?.append(toolbar);
  const closeMenu = () => {
    if (menu !== null) menu.open = false;
  };
  const focusTool = (tool) =>
    (menu === null || menu.open ? tool : menu.querySelector('summary'))?.focus();
  const highlights =
    typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight === 'function';

  let bookmarks = new Set();
  let pinned = new Set();
  let quote = '';
  let find = { ranges: [], index: -1, capped: false };
  let jump = null;
  let nextRequest = 0;
  let findTimer = null;
  let settleTimer = null;
  const pending = new Map();
  const dirty = new Set();
  const codeSignatures = new WeakMap();

  const fill = (template, ...values) =>
    template.replace(/\{(\d+)\}/gu, (token, index) => String(values[Number(index)] ?? token));
  const threadId = () => window.clawExtras.threadId() ?? null;
  const bookmarkKey = (thread, message) => `${thread}\u0000${message}`;
  const send = (payload) => window.clawExtras.post(EXTRA, payload);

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

  function announce(text) {
    announcer.textContent = '';
    window.setTimeout(() => {
      announcer.textContent = text;
    }, 50);
  }

  // ----- Pins -----

  function refreshPin() {
    const thread = threadId();
    pinButton.disabled = thread === null;
    pinButton.setAttribute('aria-pressed', String(thread !== null && pinned.has(thread)));
  }

  // The history list is already ordered pinned first; this only marks which ones are pinned.
  function markPinnedConversations() {
    for (const option of historySelect?.options ?? []) {
      const marked = option.dataset.navPinned === 'true';
      if (marked && !pinned.has(option.value)) {
        option.textContent = option.textContent.slice(2);
        option.removeAttribute('aria-label');
        delete option.dataset.navPinned;
      }
      if (option.value === '' || marked || !pinned.has(option.value)) continue;
      option.dataset.navPinned = 'true';
      option.textContent = `\u2605 ${option.textContent}`;
      option.setAttribute('aria-label', `${option.textContent.slice(2)}, ${labels.pinned}`);
    }
  }

  pinButton.addEventListener('click', () => {
    const thread = threadId();
    if (thread !== null) send({ type: 'pin', threadId: thread, pinned: !pinned.has(thread) });
  });

  // ----- Quote -----

  function selectedAnswerText() {
    const selection = document.getSelection();
    if (selection === null || selection.isCollapsed || selection.rangeCount === 0) return '';
    const range = selection.getRangeAt(0);
    const bodyOf = (node) =>
      (node.nodeType === 1 ? node : node.parentElement)?.closest('.message-body');
    const start = bodyOf(range.startContainer);
    if (start === null || start === undefined || start !== bodyOf(range.endContainer)) return '';
    return selection.toString().trim().slice(0, MAX_QUOTE);
  }

  function insertQuote() {
    if (quote === '') return;
    const quoted = quote
      .split(/\r?\n/u)
      .map((line) => (line.length > 0 ? `> ${line}` : '>'))
      .join('\n');
    const current = prompt.value;
    let gap = '\n\n';
    if (current.length === 0 || current.endsWith('\n\n')) gap = '';
    else if (current.endsWith('\n')) gap = '\n';
    const room = prompt.maxLength - current.length - gap.length - 2;
    if (room < 20) return;
    prompt.value = `${current}${gap}${quoted.slice(0, room)}\n\n`;
    prompt.setSelectionRange(prompt.value.length, prompt.value.length);
    prompt.dispatchEvent(new window.Event('input', { bubbles: true }));
    prompt.focus();
    announce(labels.quoted);
  }

  document.addEventListener('selectionchange', () => {
    const text = selectedAnswerText();
    // Moving to the button with the keyboard keeps the selection; anything else forgets it.
    if (text !== '') quote = text;
    else if (!(menu ?? root).contains(document.activeElement)) quote = '';
    quoteButton.disabled = quote === '';
  });
  quoteButton.addEventListener('click', () => {
    closeMenu();
    insertQuote();
  });

  // ----- Find -----

  function clearPaint() {
    if (highlights) {
      CSS.highlights.delete('chat-nav-find');
      CSS.highlights.delete('chat-nav-find-current');
    }
    for (const current of conversation.querySelectorAll('.chat-nav-current')) {
      current.classList.remove('chat-nav-current');
    }
  }

  function collectMatches(query) {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    const pattern = new RegExp(escaped, 'giu');
    const ranges = [];
    for (const body of conversation.querySelectorAll('.message-body')) {
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        pattern.lastIndex = 0;
        for (let hit = pattern.exec(node.data); hit !== null; hit = pattern.exec(node.data)) {
          if (ranges.length >= MAX_MATCHES) return { ranges, capped: true };
          const range = document.createRange();
          range.setStart(node, hit.index);
          range.setEnd(node, hit.index + hit[0].length);
          ranges.push(range);
        }
      }
    }
    return { ranges, capped: false };
  }

  function paintMatches() {
    clearPaint();
    const { ranges, index, capped } = find;
    const query = findInput.value;
    if (query === '') {
      findCount.textContent = '';
      return;
    }
    if (ranges.length === 0) {
      findCount.textContent = labels.noMatches;
      return;
    }
    const current = ranges[index];
    if (highlights) {
      CSS.highlights.set('chat-nav-find', new Highlight(...ranges));
      if (current !== undefined)
        CSS.highlights.set('chat-nav-find-current', new Highlight(current));
    }
    current?.startContainer.parentElement?.closest('.message')?.classList.add('chat-nav-current');
    findCount.textContent = fill(
      capped ? labels.countCapped : labels.count,
      index + 1,
      capped ? MAX_MATCHES : ranges.length,
    );
  }

  function showCurrent() {
    find.ranges[find.index]?.startContainer.parentElement?.scrollIntoView({ block: 'center' });
  }

  function runFind(keepPlace) {
    const query = findInput.value.slice(0, MAX_QUERY);
    const found = query === '' ? { ranges: [], capped: false } : collectMatches(query);
    const index = Math.min(keepPlace ? Math.max(find.index, 0) : 0, found.ranges.length - 1);
    find = { ...found, index };
    paintMatches();
    if (!keepPlace) showCurrent();
  }

  function step(delta) {
    const count = find.ranges.length;
    if (count === 0) return;
    if (find.ranges.some((range) => !range.startContainer.isConnected)) {
      runFind(true);
      return;
    }
    find.index = (find.index + delta + count) % count;
    paintMatches();
    showCurrent();
  }

  function openFind() {
    findBar.hidden = false;
    findButton.setAttribute('aria-expanded', 'true');
    findInput.focus();
    findInput.select();
    if (findInput.value !== '') runFind(false);
  }

  function closeFind() {
    window.clearTimeout(findTimer);
    findBar.hidden = true;
    findButton.setAttribute('aria-expanded', 'false');
    findInput.value = '';
    find = { ranges: [], index: -1, capped: false };
    clearPaint();
    findCount.textContent = '';
    focusTool(findButton);
  }

  findButton.addEventListener('click', () => {
    closeMenu();
    if (findBar.hidden) openFind();
    else closeFind();
  });
  byId('chatNavNext').addEventListener('click', () => step(1));
  byId('chatNavPrevious').addEventListener('click', () => step(-1));
  byId('chatNavFindClose').addEventListener('click', closeFind);
  findInput.addEventListener('input', () => {
    window.clearTimeout(findTimer);
    findTimer = window.setTimeout(() => runFind(false), FIND_DELAY_MS);
  });
  findBar.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeFind();
    } else if (event.key === 'Enter' && event.target === findInput && !event.isComposing) {
      event.preventDefault();
      step(event.shiftKey ? -1 : 1);
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.isComposing || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey))
      return;
    if (event.key.toLowerCase() !== 'f') return;
    event.preventDefault();
    openFind();
  });

  // ----- Bookmarks -----

  function renderBookmarks(items) {
    const shown = items.filter(
      (item) =>
        typeof item?.threadId === 'string' &&
        typeof item.messageId === 'string' &&
        typeof item.title === 'string',
    );
    bookmarks = new Set(shown.map((item) => bookmarkKey(item.threadId, item.messageId)));
    noBookmarks.hidden = shown.length > 0;
    bookmarkItems.replaceChildren(
      ...shown.map((item) => {
        const row = element('li', 'chat-nav-item');
        const open = button(
          'chat-nav-open',
          `${item.title} \u00b7 ${String(item.added ?? '')}`,
          () => send({ type: 'openBookmark', threadId: item.threadId, messageId: item.messageId }),
        );
        open.dir = 'auto';
        const remove = button('quiet-button', labels.remove, () =>
          send({
            type: 'bookmark',
            threadId: item.threadId,
            messageId: item.messageId,
            bookmarked: false,
          }),
        );
        remove.setAttribute('aria-label', `${labels.remove}: ${item.title}`);
        row.append(open, remove);
        return row;
      }),
    );
    for (const article of conversation.querySelectorAll('.message[data-nav-bookmarked]')) {
      refreshBookmark(article);
    }
  }

  function refreshBookmark(article) {
    const toggle = article.querySelector('[data-nav-bookmark]');
    const thread = threadId();
    if (toggle === null || thread === null) return;
    const id = article.dataset.messageId;
    toggle.setAttribute(
      'aria-pressed',
      String(id !== undefined && bookmarks.has(bookmarkKey(thread, id))),
    );
  }

  /** Said and shown: the spoken region alone left the star looking dead. */
  function notSaved() {
    announce(labels.notSaved);
    window.clawExtras.notice?.(labels.notSaved);
  }

  function toggleBookmark(article) {
    const thread = threadId();
    if (thread === null) return;
    const id = article.dataset.messageId;
    if (id !== undefined) {
      send({
        type: 'bookmark',
        threadId: thread,
        messageId: id,
        bookmarked: !bookmarks.has(bookmarkKey(thread, id)),
      });
      return;
    }
    // A live answer has no saved id yet: the host finds the message the answer became. It is
    // matched by its source, which is what was saved; the drawn text has lost the Markdown.
    const body = article.querySelector('.message-body');
    const text = (
      (body && window.clawExtras.answerSource?.(body)) ??
      body?.textContent ??
      ''
    ).trim();
    if (text === '' || text.length > MAX_CODE) {
      notSaved();
      return;
    }
    nextRequest += 1;
    const requestId = `nav-${String(nextRequest)}`;
    if (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value);
    pending.set(requestId, { article, thread });
    send({ type: 'identify', threadId: thread, requestId, text });
  }

  function identified({ messageId, requestId }) {
    const request = pending.get(requestId);
    if (request === undefined) return;
    pending.delete(requestId);
    if (typeof messageId !== 'string' || messageId === '') {
      notSaved();
      return;
    }
    request.article.dataset.messageId = messageId;
    if (request.thread === threadId()) {
      send({ type: 'bookmark', threadId: request.thread, messageId, bookmarked: true });
    }
  }

  bookmarksButton.addEventListener('click', () => {
    const open = bookmarkList.hidden;
    bookmarkList.hidden = !open;
    bookmarksButton.setAttribute('aria-expanded', String(open));
    closeMenu();
    if (open) bookmarkList.focus();
    else focusTool(bookmarksButton);
  });
  function hideBookmarks() {
    bookmarkList.hidden = true;
    bookmarksButton.setAttribute('aria-expanded', 'false');
  }

  function closeBookmarks() {
    hideBookmarks();
    focusTool(bookmarksButton);
  }

  bookmarkList.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    closeBookmarks();
  });
  byId('chatNavBookmarksClose').addEventListener('click', closeBookmarks);
  // A press elsewhere closes it and leaves the focus where the person pressed.
  document.addEventListener('pointerdown', (event) => {
    if (bookmarkList.hidden) return;
    if (bookmarkList.contains(event.target) || bookmarksButton.contains(event.target)) return;
    hideBookmarks();
  });

  function startJump({ messageId, threadId: thread }) {
    if (typeof messageId !== 'string' || typeof thread !== 'string') return;
    const request = { messageId, thread };
    jump = request;
    window.setTimeout(() => {
      if (jump === request) jump = null;
    }, JUMP_WAIT_MS);
    tryJump();
  }

  function tryJump() {
    if (jump === null || threadId() !== jump.thread) return;
    const target = [...conversation.querySelectorAll('.message')].find(
      (article) => article.dataset.messageId === jump.messageId,
    );
    if (target === undefined) return;
    jump = null;
    target.scrollIntoView({ block: 'center' });
    target.focus({ preventScroll: true });
    target.classList.add('chat-nav-flash');
    window.setTimeout(() => target.classList.remove('chat-nav-flash'), FLASH_MS);
  }

  // ----- Code blocks -----

  function parseBlocks(text) {
    const blocks = [];
    let open = null;
    for (const line of text.split(/\r?\n/u)) {
      if (open === null) {
        const start = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
        if (start !== null && !(start[1].startsWith('`') && start[2].includes('`'))) {
          open = { fence: start[1], info: start[2].trim(), lines: [] };
        }
      } else if (
        line.trim().length >= open.fence.length &&
        line.trim() === open.fence[0].repeat(line.trim().length)
      ) {
        const code = open.lines.join('\n');
        if (code.trim() !== '' && blocks.length < MAX_BLOCKS)
          blocks.push({ info: open.info, code });
        open = null;
      } else {
        open.lines.push(line);
      }
    }
    return blocks;
  }

  function blockRow(block, number) {
    const name =
      block.info === '' ? fill(labels.codeBlock, number) : block.info.slice(0, NAME_LENGTH);
    const row = element('div', 'chat-nav-block');
    const title = element('code', 'chat-nav-block-name', name);
    title.dir = 'ltr';
    const actions = element('div', 'chat-nav-block-actions');
    const add = (text, onClick) => {
      const created = button('quiet-button', text, onClick);
      created.setAttribute('aria-label', `${text}: ${name}`);
      actions.append(created);
    };
    add(labels.copy, async () => {
      await navigator.clipboard.writeText(block.code);
      announce(labels.copied);
    });
    if (block.code.length <= MAX_CODE && block.info.length <= MAX_INFO) {
      for (const [action, text] of [
        ['insert', labels.insert],
        ['apply', labels.apply],
        ['save', labels.save],
        ['open', labels.open],
      ]) {
        add(text, () => send({ type: 'code', action, code: block.code, info: block.info }));
      }
    }
    row.append(title, actions);
    return row;
  }

  function decorateCode(article, body) {
    const blocks = parseBlocks(window.clawExtras.answerSource?.(body) ?? body.textContent ?? '');
    const signature = blocks.map((block) => `${block.info}\u0001${block.code}`).join('\u0002');
    if (codeSignatures.get(article) === signature) return;
    codeSignatures.set(article, signature);
    article.querySelector('.chat-nav-code')?.remove();
    if (blocks.length === 0) return;
    const details = element('details', 'chat-nav-code');
    details.append(element('summary', '', fill(labels.codeSummary, blocks.length)));
    blocks.forEach((block, index) => details.append(blockRow(block, index + 1)));
    body.after(details);
  }

  // ----- Answers -----

  function decorate(article) {
    const body = article.querySelector('.message-body');
    if (!article.classList.contains('message-assistant') || body === null) return;
    // Only a finished answer: while it streams, its text and its code blocks keep changing.
    if (body.dataset.streamPlaceholder !== 'false' || (body.textContent ?? '').trim() === '')
      return;
    if (article.querySelector('[data-nav-bookmark]') === null) {
      const toggle = button('message-action', labels.bookmark, () => toggleBookmark(article));
      toggle.dataset.navBookmark = 'true';
      toggle.title = labels.bookmark;
      toggle.setAttribute('aria-pressed', 'false');
      article.dataset.navBookmarked = 'true';
      (article.querySelector('.message-actions') ?? article.querySelector('.message-card')).append(
        toggle,
      );
    }
    refreshBookmark(article);
    decorateCode(article, body);
  }

  function settle() {
    settleTimer = null;
    for (const article of dirty) {
      if (article.isConnected) decorate(article);
    }
    dirty.clear();
    tryJump();
    refreshPin();
    if (!findBar.hidden && findInput.value !== '') runFind(true);
  }

  function noteChange(records) {
    for (const record of records) {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      const turn = target?.closest('.message');
      if (turn !== null && turn !== undefined) dirty.add(turn);
      for (const added of record.addedNodes) {
        if (added.nodeType === 1 && added.classList.contains('message')) dirty.add(added);
      }
    }
    settleTimer ??= window.setTimeout(settle, SETTLE_MS);
  }

  new MutationObserver(noteChange).observe(conversation, {
    attributeFilter: ['data-stream-placeholder', 'data-message-id'],
    attributes: true,
    characterData: true,
    childList: true,
    subtree: true,
  });
  // A conversation was opened here: its title changes, so the pin button follows it.
  const title = byId('conversationTitle');
  if (title !== null) {
    new MutationObserver(refreshPin).observe(title, {
      characterData: true,
      childList: true,
      subtree: true,
    });
  }
  if (historySelect !== null) {
    new MutationObserver(markPinnedConversations).observe(historySelect, { childList: true });
  }

  window.clawExtras.on(EXTRA, (payload) => {
    if (payload?.type === 'bookmarks' && Array.isArray(payload.items)) {
      pinned = new Set(
        Array.isArray(payload.pinned) ? payload.pinned.filter((id) => typeof id === 'string') : [],
      );
      renderBookmarks(payload.items);
      markPinnedConversations();
      refreshPin();
    } else if (payload?.type === 'identified') {
      identified(payload);
    } else if (payload?.type === 'jump') {
      startJump(payload);
    }
  });

  root.hidden = false;
  refreshPin();
  send({ type: 'sync' });
  // chat.js runs first, so answers may have finished before this file arrived.
  for (const article of conversation.querySelectorAll('.message')) dirty.add(article);
  settleTimer = window.setTimeout(settle, SETTLE_MS);
})();
