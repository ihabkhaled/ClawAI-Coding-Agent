/* global document, window, CSS */
(function () {
  'use strict';

  var rows = new Map();

  function key(requestId, callId) {
    return requestId + '\u0000' + callId;
  }

  function activityFor(requestId) {
    return document.querySelector(
      '.timeline-item[data-request-id="' + CSS.escape(requestId) + '"] .request-activity',
    );
  }

  function listFor(activity) {
    return activity.querySelector('ul, ol') || activity;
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

    // Every state keeps a clock: chat.js ticks only the newest row, and after a
    // call ends the model's turn still has to show elapsed time and silence.
    copy.appendChild(cell('small', 'activity-clock', ''));
    row.dataset.startedAt = String(Date.now());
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
      listFor(activity).appendChild(row);
      isNew = true;
    }

    draw(row, fields);
    if (isNew) row.scrollIntoView({ block: 'end' });
  }

  function onError(data) {
    if (!data.requestId) return;
    rows.forEach(function (row, id) {
      if (id.indexOf(data.requestId + '\u0000') !== 0) return;
      if (!row.isConnected) return;
      if (row.dataset.state !== 'running' && row.dataset.state !== 'waiting') return;
      row.dataset.state = 'stopped';
    });
  }

  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data) return;
    // The conversation was rebuilt: every remembered row is gone with it.
    if (data.type === 'historyLoaded' || data.type === 'accountReset') {
      rows.clear();
      return;
    }
    if (data.type === 'error') {
      onError(data);
      return;
    }
    if (data.type !== 'streamEvent') return;
    if (data.event && data.event.type === 'TOOL_ROW') onToolRow(data);
  });
})();
