/* global document, window, CSS */
(function () {
  'use strict';

  var rows = new Map();
  var notes = new Map();

  function key(requestId, callId) {
    return requestId + '\u0000' + callId;
  }

  function activityFor(requestId) {
    return document.querySelector(
      '.timeline-item[data-request-id="' + CSS.escape(requestId) + '"] .request-activity',
    );
  }

  function cell(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function draw(row, fields) {
    row.className = 'activity-item tool-row';
    row.dataset.state = fields.state || 'running';
    row.dataset.group = fields.group || '';
    row.dataset.subject = fields.title || fields.subject || '';
    row.dataset.callId = fields.callId;
    row.replaceChildren();

    row.appendChild(cell('span', 'activity-marker', ''));

    var copy = cell('div', 'activity-copy');
    copy.appendChild(cell('strong', '', fields.verb || ''));

    var subject = cell('span', '', fields.subject || '');
    if (fields.title) subject.title = String(fields.title);
    subject.setAttribute('dir', 'auto');
    copy.appendChild(subject);

    if (fields.meta) copy.appendChild(cell('small', '', fields.meta));
    if (fields.reason) copy.appendChild(cell('small', '', fields.reason));
    row.appendChild(copy);
  }

  function label(name, value) {
    var source = document.getElementById('toolTimelineLabels');
    var text = (source && source.dataset[name]) || '{0}';
    return text.replace('{0}', String(value === undefined ? '' : value));
  }

  /** Which kinds are counted together in a group's header, in the order they are read. */
  var BUCKETS = {
    read: ['read'],
    search: ['search'],
    list: ['list'],
    edit: ['edit', 'create', 'delete', 'rename'],
    run: ['run'],
    web: ['web', 'browser'],
    other: ['git', 'agent', 'other', ''],
  };
  var LOOKING = ['read', 'search', 'list'];
  var LIVE_ROWS = 3;

  function rowsOf(group) {
    return Array.from(group.querySelectorAll('li.tool-row'));
  }

  /** A failure is over when the same call on the same subject later worked. */
  function recovered(row, index, all) {
    return all.slice(index + 1).some(function (later) {
      return (
        later.dataset.state === 'done' &&
        later.dataset.group === row.dataset.group &&
        later.dataset.subject === row.dataset.subject
      );
    });
  }

  function headerText(all) {
    var parts = [];
    Object.keys(BUCKETS).forEach(function (bucket) {
      var count = all.filter(function (row) {
        return BUCKETS[bucket].indexOf(row.dataset.group) !== -1;
      }).length;
      if (count > 0) parts.push(label(bucket + (count === 1 ? 'One' : 'Many'), count));
    });
    return parts.join(', ');
  }

  /** Draws a group's header and decides whether it is folded. */
  function settle(group) {
    var all = rowsOf(group);
    var summary = group.querySelector('summary');
    var details = group.firstElementChild;
    var failed = all.filter(function (row) {
      return row.dataset.state === 'failed';
    });
    var unrecovered = all.some(function (row, index) {
      return row.dataset.state === 'failed' && !recovered(row, index, all);
    });
    var attention =
      unrecovered ||
      all.some(function (row) {
        return row.dataset.state === 'waiting';
      });
    var looking = all.every(function (row) {
      return LOOKING.indexOf(row.dataset.group) !== -1;
    });
    var single = all.length < 2;
    var sealed = group.dataset.sealed !== undefined;
    var focus = document.body.dataset.viewDensity === 'focus';

    summary.hidden = single;
    group.dataset.state = attention ? 'failed' : sealed ? 'done' : 'running';
    summary.querySelector('strong').textContent = label(looking ? 'explored' : 'worked');
    summary.querySelector('.tool-group-counts').textContent = headerText(all);
    summary.querySelector('.tool-group-failed').textContent =
      failed.length > 0 ? label(unrecovered ? 'failed' : 'recovered', failed.length) : '';

    if (group.dataset.userToggled === undefined) {
      details.open = single || attention || (!sealed && !focus);
    }

    var limited = !single && !sealed && group.dataset.showAll === undefined;
    var hidden = 0;
    all.forEach(function (row, index) {
      var state = row.dataset.state;
      row.hidden =
        limited && index < all.length - LIVE_ROWS && state !== 'failed' && state !== 'waiting';
      if (row.hidden) hidden += 1;
    });
    var earlier = group.querySelector('.tool-group-earlier');
    earlier.hidden = hidden === 0;
    earlier.textContent = label('earlier', hidden);
  }

  function createGroup(activity) {
    seal(activity);
    var group = cell('li', 'activity-item tool-group');
    var details = document.createElement('details');
    details.open = true;
    var summary = document.createElement('summary');
    summary.appendChild(cell('span', 'activity-marker', ''));
    summary.appendChild(cell('strong', '', ''));
    summary.appendChild(cell('span', 'tool-group-counts', ''));
    summary.appendChild(cell('small', 'tool-group-failed', ''));
    // A person's choice wins over every later fold.
    summary.addEventListener('click', function () {
      group.dataset.userToggled = '';
    });
    var earlier = cell('button', 'tool-group-earlier', '');
    earlier.type = 'button';
    earlier.hidden = true;
    earlier.addEventListener('click', function () {
      group.dataset.showAll = '';
      settle(group);
    });
    details.append(summary, earlier, cell('ol', 'tool-group-rows'));
    group.appendChild(details);
    activity.appendChild(group);
    return group;
  }

  /** Rows that follow each other share a group; a note or any other line ends it. */
  function groupFor(activity) {
    var last = activity.lastElementChild;
    if (last && last.classList.contains('tool-group') && last.dataset.sealed === undefined) {
      return last;
    }
    return createGroup(activity);
  }

  /** The run moved on: the groups behind it fold. */
  function seal(activity) {
    Array.from(activity.children).forEach(function (child) {
      if (!child.classList.contains('tool-group') || child.dataset.sealed !== undefined) return;
      child.dataset.sealed = '';
      settle(child);
    });
  }

  function sealRequest(requestId) {
    var activity = requestId && activityFor(requestId);
    if (activity) seal(activity);
  }

  function onToolRow(data) {
    var fields = data.event;
    if (!fields || !data.requestId || !fields.callId) return;
    var activity = activityFor(data.requestId);
    if (!activity) return;
    activity.hidden = false;

    var id = key(data.requestId, fields.callId);
    var row = rows.get(id);
    var isNew = false;
    if (!row || !row.isConnected) {
      row = document.createElement('li');
      rows.set(id, row);
      groupFor(activity).querySelector('.tool-group-rows').appendChild(row);
      isNew = true;
    }

    draw(row, fields);
    settle(row.closest('.tool-group'));
    if (isNew && following()) row.scrollIntoView({ block: 'end' });
  }

  /** What the model said before a call: one plain line per turn, text only. */
  function onToolNote(data) {
    var fields = data.event;
    if (!data.requestId || !fields.turnId || !fields.text) return;
    var activity = activityFor(data.requestId);
    if (!activity) return;
    var id = key(data.requestId, fields.turnId);
    var known = notes.get(id);
    if (known && known.isConnected) return;
    activity.hidden = false;
    var note = cell('li', 'activity-item tool-note', fields.text);
    note.setAttribute('dir', 'auto');
    notes.set(id, note);
    seal(activity);
    activity.appendChild(note);
    if (following()) note.scrollIntoView({ block: 'end' });
  }

  function following() {
    return window.clawExtras?.following?.() !== false;
  }

  function onError(data) {
    if (!data.requestId) return;
    rows.forEach(function (row, id) {
      if (id.indexOf(data.requestId + '\u0000') !== 0) return;
      if (!row.isConnected) return;
      if (row.dataset.state !== 'running' && row.dataset.state !== 'waiting') return;
      row.dataset.state = 'stopped';
      settle(row.closest('.tool-group'));
    });
    sealRequest(data.requestId);
  }

  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data) return;
    // The conversation was rebuilt: every remembered row is gone with it.
    if (data.type === 'historyLoaded' || data.type === 'accountReset') {
      rows.clear();
      notes.clear();
      return;
    }
    if (data.type === 'error') {
      onError(data);
      return;
    }
    if (data.type === 'result') {
      sealRequest(data.requestId);
      return;
    }
    if (data.type !== 'streamEvent') return;
    var type = data.event && data.event.type;
    if (type === 'CONTENT_DELTA' || type === 'STOPPED') sealRequest(data.requestId);
    if (data.event && data.event.type === 'TOOL_ROW') onToolRow(data);
    if (data.event && data.event.type === 'TOOL_NOTE') onToolNote(data);
  });
})();
