/* model-team: shows the helper models' review. Every word comes from the host. */
/* global document, window */

(() => {
  const id = 'model-team';
  const byId = (name) => document.querySelector(`#modelTeam${name}`);
  const root = byId('');
  if (root === null) return;
  const parts = {
    actions: byId('Actions'),
    details: byId('Details'),
    dismiss: byId('Dismiss'),
    findings: byId('Findings'),
    fix: byId('Fix'),
    log: byId('Log'),
    notes: byId('Notes'),
    status: byId('Status'),
    stop: byId('Stop'),
  };

  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  };

  const findingItem = (finding) => {
    const item = element('li', 'model-team-finding', '');
    item.dataset.decision = finding.decision;
    const heading = element('div', 'model-team-finding-heading', '');
    heading.append(
      element('strong', 'model-team-decision', finding.decisionLabel),
      element('span', 'model-team-finding-title', finding.title),
    );
    item.append(
      heading,
      element(
        'div',
        'model-team-finding-place',
        [finding.place, finding.severity, finding.helper].join(' · '),
      ),
    );
    if (finding.reason.length > 0) {
      item.append(element('div', 'model-team-finding-reason', finding.reason));
    }
    return item;
  };

  const render = (panel) => {
    root.hidden = !panel.visible;
    parts.status.textContent = panel.status;
    parts.stop.hidden = !panel.running;
    parts.dismiss.hidden = panel.running;
    parts.actions.hidden = panel.running;
    parts.fix.hidden = !panel.canFix;
    parts.details.hidden = panel.findings.length + panel.notes.length === 0;
    parts.findings.replaceChildren(...panel.findings.map(findingItem));
    parts.notes.replaceChildren(
      ...panel.notes.map((note) => element('li', 'model-team-note', note)),
    );
  };

  const send = (action) => () => window.clawExtras.post(id, { action });
  parts.stop.addEventListener('click', send('stop'));
  parts.dismiss.addEventListener('click', send('dismiss'));
  parts.fix.addEventListener('click', send('fix'));
  parts.log.addEventListener('click', send('log'));

  window.clawExtras.on(id, render);
  // A panel opened after a review still shows it.
  send('state')();
})();
