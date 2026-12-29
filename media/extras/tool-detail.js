/* global document, window, CSS */
(function () {
  'use strict';

  /** A long output opens on its last lines; the rest is one press away. */
  var PREVIEW_LINES = 12;

  // By request and call: the row is redrawn on every state change, and the
  // detail may arrive before or after the call's last one.
  var details = new Map();

  function label(name) {
    var source = document.getElementById('toolDetailLabels');
    return (source && source.dataset[name]) || '';
  }

  function cell(tag, className, text) {
    var node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }

  function rowFor(requestId, callId) {
    return document.querySelector(
      '.timeline-item[data-request-id="' +
        CSS.escape(requestId) +
        '"] li.tool-row[data-call-id="' +
        CSS.escape(callId) +
        '"]',
    );
  }

  function link(className, text, onPress) {
    var button = cell('button', className, text);
    button.type = 'button';
    button.addEventListener('click', onPress);
    return button;
  }

  function outputBody(box, pre, fields) {
    var lines = fields.output.split('\n');
    var folded = lines.length > PREVIEW_LINES;
    pre.textContent = folded ? lines.slice(-PREVIEW_LINES).join('\n') : fields.output;
    if (fields.truncated) box.appendChild(cell('small', 'tool-detail-cut', label('earlier')));
    box.appendChild(pre);
    if (!folded) return box;
    var all = link('tool-detail-link', label('all').replace('{0}', String(lines.length)), () => {
      pre.textContent = fields.output;
      pre.focus();
      all.remove();
    });
    box.appendChild(all);
    return box;
  }

  /** Both act on the host's record of the last run; the panel only names the edit. */
  function editActions(change) {
    var actions = cell('div', 'tool-detail-actions', '');
    ['diff', 'revert'].forEach(function (action) {
      actions.appendChild(
        link('tool-detail-link', label(action), function () {
          window.clawExtras.post('tool-detail', { action: action, change: change });
        }),
      );
    });
    return actions;
  }

  /** Command output and code read left to right in every language. */
  function body(fields) {
    var box = cell('div', 'tool-detail', '');
    var pre = cell('pre', 'tool-detail-text', '');
    pre.dir = 'ltr';
    pre.tabIndex = 0;
    if (typeof fields.output === 'string') return outputBody(box, pre, fields);
    (fields.lines || []).forEach(function (line) {
      var kind =
        line.sign === '+' ? ' tool-diff-added' : line.sign === '-' ? ' tool-diff-removed' : '';
      pre.appendChild(cell('span', 'tool-diff-line' + kind, line.sign + ' ' + line.text + '\n'));
    });
    box.appendChild(pre);
    if (fields.truncated) box.appendChild(cell('small', 'tool-detail-cut', label('more')));
    if (fields.change) box.appendChild(editActions(String(fields.change)));
    return box;
  }

  function open(entry, row, isOpen) {
    entry.box.hidden = !isOpen;
    entry.toggle.setAttribute('aria-expanded', String(isOpen));
    row.classList.toggle('tool-row-open', isOpen);
  }

  function attach(row, entry) {
    var copy = row.querySelector('.activity-copy');
    if (!copy) return;
    if (entry.counts) copy.appendChild(entry.counts);
    if (!entry.toggle) return;
    copy.appendChild(entry.toggle);
    row.appendChild(entry.box);
    // A failure shows itself until the person says otherwise.
    open(entry, row, entry.choice === undefined ? row.dataset.state === 'failed' : entry.choice);
  }

  function build(fields, id, requestId) {
    var isOutput = typeof fields.output === 'string';
    var entry = { choice: undefined };
    if (!isOutput) {
      entry.counts = cell('small', 'tool-counts', '');
      entry.counts.dir = 'ltr';
      entry.counts.append(
        cell('span', 'tool-diff-added', '+' + Number(fields.added || 0)),
        document.createTextNode(' '),
        cell('span', 'tool-diff-removed', '\u2212' + Number(fields.removed || 0)),
      );
    }
    var empty = isOutput ? fields.output.length === 0 : !(fields.lines && fields.lines.length);
    if (empty) return entry;
    entry.box = body(fields);
    entry.toggle = cell('button', 'tool-detail-toggle', '');
    entry.toggle.type = 'button';
    entry.toggle.setAttribute('aria-label', label(isOutput ? 'output' : 'changes'));
    entry.toggle.addEventListener('click', function () {
      var row = rowFor(requestId, id);
      if (!row) return;
      entry.choice = entry.box.hidden;
      open(entry, row, entry.choice);
    });
    return entry;
  }

  function key(requestId, callId) {
    return requestId + '\u0000' + callId;
  }

  /** A new run's edit replaces the record, so the links of earlier answers go. */
  function retireActions(requestId) {
    details.forEach(function (entry, id) {
      if (id.indexOf(requestId + '\u0000') === 0 || !entry.box) return;
      var actions = entry.box.querySelector('.tool-detail-actions');
      if (actions) actions.remove();
    });
  }

  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data) return;
    if (data.type === 'historyLoaded' || data.type === 'accountReset') {
      details.clear();
      return;
    }
    var fields = data.type === 'streamEvent' && data.event;
    if (!fields || !data.requestId || !fields.callId) return;
    if (fields.type !== 'TOOL_DETAIL' && fields.type !== 'TOOL_ROW') return;
    var id = key(data.requestId, fields.callId);
    var row = rowFor(data.requestId, fields.callId);
    if (fields.type === 'TOOL_DETAIL' && row) {
      var old = details.get(id);
      if (old) {
        [old.counts, old.toggle, old.box].forEach(function (node) {
          if (node) node.remove();
        });
      }
      if (fields.change) retireActions(data.requestId);
      details.set(id, build(fields, fields.callId, data.requestId));
    }
    var entry = details.get(id);
    // The timeline script runs first, so a redrawn row is already there.
    if (row && entry) attach(row, entry);
  });
})();
