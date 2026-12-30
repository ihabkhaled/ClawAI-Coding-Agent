/* global document, window, CSS */
(function () {
  'use strict';

  var QUIET_AFTER_SECONDS = 45;
  var STARTS = ['TOOL_LIVE', 'TOOL_ROW', 'TOOL_NOTE'];
  var runs = new Map();
  /** Requests the host is working on, with or without a line here yet. */
  var active = [];
  var timer;

  function label(name, value) {
    var source = document.getElementById('toolLiveLabels');
    return ((source && source.dataset[name]) || '').replace('{0}', String(value));
  }

  function seconds(since) {
    return Math.floor((Date.now() - since) / 1000);
  }

  function paint(run) {
    var quiet = seconds(run.lastEventAt);
    var text = label('working', seconds(run.startedAt));
    if (quiet >= QUIET_AFTER_SECONDS) text += ' \u00b7 ' + label('quiet', quiet);
    run.text.textContent = text;
  }

  function onScreen(requestId) {
    return (
      document.querySelector('.timeline-item[data-request-id="' + CSS.escape(requestId) + '"]') !==
      null
    );
  }

  /** The one live run of the conversation on screen; with two, Esc does not guess. */
  function stoppable() {
    var live = new Set(active.concat(Array.from(runs.keys())).filter(onScreen));
    var only = live.size === 1 ? live.values().next().value : undefined;
    return runs.has(only) ? only : undefined;
  }

  function offerStop() {
    var target = stoppable();
    runs.forEach(function (run, requestId) {
      run.hint.hidden = requestId !== target;
    });
  }

  /** Anything open that Esc belongs to, even when the focus is elsewhere. */
  var OPEN_SURFACES = [
    '#pickerPanel',
    '#chatNavFindBar:not([hidden])',
    '#mentionPanel:not([hidden])',
    '#chatNavBookmarkList:not([hidden])',
    '#connectionSettingsPanel:not([hidden])',
    '#approvalPanel:not([hidden])',
    '#questionPanel:not([hidden])',
    '#workspaceMenu[data-open="true"]',
    '#moreSettings[open]',
  ].join(',');

  /** Where Esc belongs to the person's typing. */
  var TEXT_FIELDS = [
    'textarea',
    'input:not([type="button"], [type="submit"], [type="checkbox"], [type="radio"])',
    '[contenteditable]:not([contenteditable="false"])',
  ].join(',');

  /** A field where Esc is the person's. An empty message box has nothing to lose. */
  function typing(element) {
    var field = element && element.closest && element.closest(TEXT_FIELDS);
    return Boolean(field) && !(field.id === 'prompt' && field.value === '');
  }

  function claimed(event) {
    if (event.defaultPrevented || event.repeat || event.isComposing) return true;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return true;
    if (typing(event.target) || typing(document.activeElement)) return true;
    var tag = event.target && event.target.tagName;
    return tag === 'SELECT' || document.querySelector(OPEN_SURFACES) !== null;
  }

  // On window, so every list and menu has had the key first.
  window.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || runs.size === 0 || claimed(event)) return;
    var target = stoppable();
    if (target === undefined) return;
    event.preventDefault();
    window.clawExtras.stop(target);
  });

  function tick() {
    runs.forEach(paint);
  }

  function stop(requestId) {
    var run = runs.get(requestId);
    if (!run) return;
    run.line.remove();
    runs.delete(requestId);
    offerStop();
    if (runs.size > 0) return;
    window.clearInterval(timer);
    timer = undefined;
  }

  function start(requestId) {
    var activity = document.querySelector(
      '.timeline-item[data-request-id="' + CSS.escape(requestId) + '"] .request-activity',
    );
    if (!activity) return;
    var card = activity.parentElement;
    var line = document.createElement('div');
    line.className = 'tool-live';
    var icon = document.createElement('span');
    icon.className = 'tool-live-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '\u2733';
    var text = document.createElement('span');
    var hint = document.createElement('span');
    hint.className = 'tool-live-stop';
    hint.textContent = '\u00b7 ' + label('stop');
    line.append(icon, text, hint);
    card.insertBefore(line, card.querySelector('.message-actions'));
    var run = {
      line: line,
      text: text,
      hint: hint,
      startedAt: Date.now(),
      lastEventAt: Date.now(),
    };
    runs.set(requestId, run);
    offerStop();
    paint(run);
    if (timer === undefined) timer = window.setInterval(tick, 1000);
    if (window.clawExtras?.following?.() !== false) line.scrollIntoView({ block: 'end' });
  }

  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data) return;
    if (data.type === 'state') {
      var queue = data.state && data.state.generationQueue;
      active = [(queue && queue.active) || []]
        .flat()
        .filter((request) => request.kind === 'agent' || request.kind === 'chat')
        .map((request) => request.id);
      offerStop();
      return;
    }
    if (data.type === 'historyLoaded' || data.type === 'accountReset') {
      Array.from(runs.keys()).forEach(stop);
      return;
    }
    if (data.type === 'result' || data.type === 'error' || data.type === 'requestDropped') {
      stop(data.requestId);
      return;
    }
    if (data.type !== 'streamEvent' || !data.requestId || !data.event) return;
    if (data.event.type === 'STOPPED') {
      stop(data.requestId);
      return;
    }
    var run = runs.get(data.requestId);
    if (run) {
      run.lastEventAt = Date.now();
      paint(run);
    } else if (STARTS.indexOf(data.event.type) !== -1) {
      start(data.requestId);
    }
  });
})();
