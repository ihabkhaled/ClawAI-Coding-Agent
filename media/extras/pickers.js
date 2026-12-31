/* global document, Event, window */

// The history and model lists. Each `<select>` keeps the data and the choice:
// picking a row sets its value and fires `change`, exactly as the native list did.
(() => {
  const byId = (id) => document.querySelector(`#${id}`);
  const labels = byId('pickersLabels')?.dataset;
  const history = byId('historySelect');
  const model = byId('modelSelect');
  if (labels === undefined || history === null || model === null) return;
  const judge = byId('judgeModel');
  const effort = byId('effortMode');
  const runMode = byId('runMode');

  const COST_SYMBOLS = { FREE: '0', CHEAP: '$', STANDARD: '$$', PREMIUM: '$$$', ULTRA: '$$$$' };
  const OPEN_KEYS = ['Enter', ' ', 'ArrowDown', 'ArrowUp'];
  const DAY_MS = 86_400_000;
  const GAP = 8;
  const language = document.documentElement.lang || 'en';

  let state = { history: [], models: [] };
  let open = null;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function dayStart(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  }

  function capitalize(text) {
    return text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
  }

  function dayHeading(date, now) {
    const days = Math.round((dayStart(now) - dayStart(date)) / DAY_MS);
    if (days <= 1) {
      const relative = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
      return capitalize(relative.format(days <= 0 ? 0 : -1, 'day'));
    }
    const year = date.getFullYear() === now.getFullYear() ? undefined : 'numeric';
    return new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', year }).format(date);
  }

  // "2m", "1h", "1d": the platform's own narrow units, so no string of ours.
  function age(date, now) {
    const minutes = Math.max(0, Math.floor((now - date) / 60_000));
    if (minutes < 1) {
      return new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(0, 'second');
    }
    let [value, unit] = [minutes, 'minute'];
    if (minutes >= 1440) [value, unit] = [Math.floor(minutes / 1440), 'day'];
    else if (minutes >= 60) [value, unit] = [Math.floor(minutes / 60), 'hour'];
    return new Intl.NumberFormat(language, {
      style: 'unit',
      unit,
      unitDisplay: 'narrow',
    }).format(value);
  }

  /** Pinned first, then one group per day, newest first. */
  function historyGroups() {
    const now = new Date();
    const times = new Map(
      state.history.map((thread) => [thread.id, thread.updatedAt ?? thread.createdAt]),
    );
    const rows = [...history.options]
      .filter((option) => option.value !== '')
      .map((option) => {
        const time = new Date(times.get(option.value) ?? '');
        const pinned = option.dataset.navPinned === 'true';
        return {
          value: option.value,
          name: pinned ? option.textContent.slice(2) : option.textContent,
          date: Number.isNaN(time.getTime()) ? null : time,
          pinned,
        };
      });
    rows.sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));
    const groups = new Map();
    for (const row of [
      ...rows.filter((each) => each.pinned),
      ...rows.filter((each) => !each.pinned),
    ]) {
      let heading = '';
      if (row.pinned) heading = labels.pinned;
      else if (row.date !== null) heading = dayHeading(row.date, now);
      const group = groups.get(heading) ?? [];
      group.push({ ...row, mark: row.date === null ? '' : age(row.date, now) });
      groups.set(heading, group);
    }
    return [...groups];
  }

  function modelRow(option) {
    const entry = state.models.find((each) => each.key === option.value);
    return {
      value: option.value,
      name: entry?.displayName ?? option.textContent,
      mark: COST_SYMBOLS[entry?.costClass] ?? '',
      hint: option.title,
      dimmed: option.classList.contains('model-dimmed'),
      disabled: option.disabled,
    };
  }

  // The provider groups stay; the first one (routing) sits right under the title.
  function modelGroups(select = model) {
    const groups = [...select.querySelectorAll('optgroup')].map((group, index) => [
      // Only the model list opens with the routing group, which needs no heading.
      index === 0 && select === model ? '' : group.label,
      [...group.querySelectorAll('option')].map(modelRow),
    ]);
    const loose = [...select.children].filter((child) => child.tagName === 'OPTION').map(modelRow);
    if (loose.length === 0) return groups;
    // The judge's "first selected model" row leads; a model that is gone trails.
    return select === model ? [...groups, ['', loose]] : [['', loose], ...groups];
  }

  const PICKERS = new Map([
    [history, { title: () => '', label: labels.history, groups: historyGroups, below: true }],
    [model, { title: () => labels.model, label: labels.model, groups: modelGroups, below: false }],
  ]);
  if (judge !== null) {
    PICKERS.set(judge, {
      title: () => labels.judge,
      label: labels.judge,
      groups: () => modelGroups(judge),
      below: false,
    });
  }

  function close(refocus) {
    if (open === null) return;
    const { panel, select } = open;
    open = null;
    panel.remove();
    select.setAttribute('aria-expanded', 'false');
    if (refocus) select.focus();
  }

  function choose(select, value) {
    close(true);
    // Picking what is already open would only load it again.
    if (select.value === value) return;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function rowButton(select, row) {
    const selected = row.value === select.value;
    const button = element('button', 'picker-row');
    button.type = 'button';
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = -1;
    button.dataset.value = row.value;
    button.disabled = row.disabled === true;
    if (row.hint) button.title = row.hint;
    if (row.dimmed) button.classList.add('model-dimmed');
    const name = element('span', 'picker-name', row.name);
    name.dir = 'auto';
    if (selected && select !== history) {
      const check = element('span', 'picker-check', '✓');
      check.setAttribute('aria-hidden', 'true');
      name.append(check);
    }
    const text = element('span', 'picker-text');
    text.append(name);
    // The second line: the cost band in words, and why a model is dimmed.
    if (select !== history && row.hint) text.append(element('span', 'picker-hint', row.hint));
    button.append(text, element('span', 'picker-mark', row.mark));
    button.addEventListener('click', () => choose(select, row.value));
    return button;
  }

  /** Narrows the model rows to those whose name or hint holds the typed words. */
  function filterRows(groups, query, empty) {
    const wanted = query.trim().toLocaleLowerCase(language);
    let found = 0;
    for (const { heading, rows } of groups) {
      let visible = 0;
      for (const { button, words } of rows) {
        button.hidden = !words.includes(wanted);
        if (!button.hidden) visible += 1;
      }
      if (heading !== undefined) heading.hidden = visible === 0;
      found += visible;
    }
    empty.hidden = found > 0;
  }

  function searchBox(groups, empty) {
    const search = element('input', 'picker-search');
    search.type = 'search';
    search.placeholder = labels.search;
    search.setAttribute('aria-label', labels.search);
    search.addEventListener('input', () => filterRows(groups, search.value, empty));
    return search;
  }

  /** The effort select drawn as one row of buttons; the select keeps the value. */
  function effortControl() {
    if (effort === null) return [];
    const group = element('div', 'picker-effort');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', labels.effort);
    const buttons = [...effort.options].map((option) => {
      const button = element('button', 'picker-level', option.textContent);
      button.type = 'button';
      button.disabled = effort.disabled;
      button.setAttribute('aria-pressed', String(option.value === effort.value));
      button.addEventListener('click', () => {
        effort.value = option.value;
        effort.dispatchEvent(new Event('change', { bubbles: true }));
        for (const each of buttons) each.setAttribute('aria-pressed', String(each === button));
      });
      return button;
    });
    group.append(...buttons);
    return [element('strong', 'picker-heading', labels.effort), group];
  }

  function compareLink() {
    if (runMode === null || runMode.disabled) return [];
    const link = element('button', 'picker-link', `${labels.compare}…`);
    link.type = 'button';
    link.addEventListener('click', () => {
      close(true);
      runMode.value = 'compare';
      runMode.dispatchEvent(new Event('change', { bubbles: true }));
    });
    return [link];
  }

  /** Under the header for history; above the composer for the model. */
  function place(panel, select, below) {
    const anchor = select.closest(below ? 'header' : 'form') ?? select;
    const box = anchor.getBoundingClientRect();
    const space = below ? window.innerHeight - box.bottom : box.top;
    if (below) panel.style.top = `${box.bottom + GAP}px`;
    else panel.style.bottom = `${window.innerHeight - box.top + GAP}px`;
    panel.style.maxHeight = `${Math.max(120, space - GAP * 2)}px`;
  }

  function show(select) {
    if (open?.select === select) {
      close(true);
      return;
    }
    close(false);
    const picker = PICKERS.get(select);
    const panel = element('div', 'picker-panel');
    panel.id = 'pickerPanel';
    // A dialog around the list: a listbox may hold options only, not a search box or buttons.
    const list = element('div', 'picker-list');
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', picker.label);
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', picker.label);
    const title = picker.title();
    if (title !== '') panel.append(element('strong', 'picker-title', title));
    const groups = picker.groups().map(([heading, rows]) => {
      const head = heading === '' ? undefined : element('strong', 'picker-heading', heading);
      if (head !== undefined) list.append(head);
      const built = rows.map((row) => ({
        button: rowButton(select, row),
        words: `${row.name} ${row.hint ?? ''}`.toLocaleLowerCase(language),
      }));
      list.append(...built.map((each) => each.button));
      return { heading: head, rows: built };
    });
    let search;
    if (select !== history) {
      const empty = element('p', 'picker-empty', labels.noMatch);
      empty.setAttribute('role', 'status');
      empty.hidden = true;
      search = searchBox(groups, empty);
      const extras = select === model ? [...effortControl(), ...compareLink()] : [];
      panel.append(search, list, empty, ...extras);
    } else {
      panel.append(list);
    }
    const rows = [...panel.querySelectorAll('.picker-row:not(:disabled)')];
    // Nothing to list yet: the native control still says so.
    if (rows.length === 0) return;
    document.body.append(panel);
    open = { panel, select, search };
    select.setAttribute('aria-expanded', 'true');
    place(panel, select, picker.below);
    const current = rows.find((row) => row.getAttribute('aria-selected') === 'true') ?? rows[0];
    current.tabIndex = 0;
    current.focus();
  }

  /** Arrows, Home, End and first-letter jumps, as the native list had. */
  function moveTo(event) {
    const rows = [...open.panel.querySelectorAll('.picker-row:not(:disabled)')].filter(
      (row) => row.hidden !== true,
    );
    const at = rows.indexOf(document.activeElement);
    const steps = {
      ArrowDown: (at + 1) % rows.length,
      ArrowUp: (at - 1 + rows.length) % rows.length,
      Home: 0,
      End: rows.length - 1,
    };
    let next = steps[event.key];
    const typed = event.key.length === 1 && event.key !== ' ';
    // With a search box, typing on a row goes on into the box.
    if (typed && open.search !== undefined) {
      if (!event.ctrlKey && !event.metaKey && !event.altKey) open.search.focus();
      return;
    }
    if (next === undefined && typed) {
      const letter = event.key.toLocaleLowerCase(language);
      const ordered = [...rows.slice(at + 1), ...rows.slice(0, at + 1)];
      next = rows.indexOf(
        ordered.find((row) => row.textContent.toLocaleLowerCase(language).startsWith(letter)),
      );
    }
    if (next === undefined || next < 0) return;
    event.preventDefault();
    rows[next].focus();
  }

  /** Arrows and Enter from the search box act on the first match. */
  function fromSearch(event) {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key !== 'ArrowDown' && event.key !== 'Enter') return;
    const first = [...open.panel.querySelectorAll('.picker-row:not(:disabled)')].find(
      (row) => row.hidden !== true,
    );
    event.preventDefault();
    if (event.key === 'ArrowDown') first?.focus();
    else first?.click();
  }

  /** Tab walks the model dialog and leaves it only past its first or last control. */
  function leavesPanel(event) {
    if (open.search === undefined) return true;
    if (event.shiftKey) return event.target === open.search;
    const controls = [...open.panel.querySelectorAll('button:not(:disabled)')].filter(
      (node) => node.hidden !== true,
    );
    return event.target === controls[controls.length - 1];
  }

  for (const select of PICKERS.keys()) {
    select.setAttribute('aria-expanded', 'false');
    select.addEventListener('mousedown', (event) => {
      if (event.button !== 0 || select.disabled) return;
      event.preventDefault();
      show(select);
    });
    select.addEventListener('keydown', (event) => {
      if (!OPEN_KEYS.includes(event.key) || select.disabled) return;
      event.preventDefault();
      show(select);
    });
  }

  // Capture, so Escape closes the list before anything else acts on it.
  document.addEventListener(
    'keydown',
    (event) => {
      if (open === null || !open.panel.contains(event.target)) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      } else if (event.key === 'Tab') {
        if (leavesPanel(event)) close(true);
      } else if (event.target === open.search) {
        fromSearch(event);
      } else if (event.target.classList.contains('picker-row')) {
        moveTo(event);
      }
    },
    true,
  );
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (open === null || open.panel.contains(event.target) || event.target === open.select)
        return;
      close(false);
    },
    true,
  );
  window.addEventListener('resize', () => close(false));
  window.addEventListener('message', (event) => {
    if (event.data?.type === 'state') {
      state = {
        history: event.data.state?.history ?? [],
        models: event.data.state?.models ?? [],
      };
    } else if (event.data?.type === 'accountReset') {
      // The list shows the previous account's conversations.
      state = { history: [], models: [] };
      close(false);
    }
  });
})();
