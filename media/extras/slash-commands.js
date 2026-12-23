/* global window, document */

(() => {
  const EXTRA = 'slash-commands';
  const COMMAND = /^\/([a-z][a-z0-9-]{1,63})$/u;
  const form = document.querySelector('#composer');
  const prompt = document.querySelector('#prompt');
  const list = document.querySelector('#mentionList');
  if (form === null || prompt === null || list === null || window.clawExtras === undefined) return;

  let commands = new Map();
  const refresh = () => window.clawExtras.post(EXTRA, { type: 'list' });

  function describe() {
    for (const option of list.children) {
      if (option.querySelector('.slash-command-description') !== null) continue;
      const name = COMMAND.exec(option.textContent ?? '')?.[1];
      const description = commands.get(name)?.description;
      if (typeof description !== 'string' || description.length === 0) continue;
      const text = document.createElement('span');
      text.className = 'slash-command-description';
      text.dir = 'auto';
      text.textContent = description;
      option.append(' ', text);
    }
  }

  window.clawExtras.on(EXTRA, (payload) => {
    if (!Array.isArray(payload?.commands)) return;
    commands = new Map(payload.commands.map((command) => [command.name, command]));
    describe();
  });

  // The list is drawn again on every keystroke and arrow key.
  new window.MutationObserver(describe).observe(list, { childList: true });
  prompt.addEventListener('focus', refresh);

  // Capture phase, so a panel command never becomes a message. Only a command
  // alone in the box counts: with anything after it, it is sent as typed.
  document.addEventListener(
    'submit',
    (event) => {
      if (event.target !== form) return;
      const name = COMMAND.exec(prompt.value.trim().toLowerCase())?.[1];
      if (commands.get(name)?.panel !== true) return;
      event.preventDefault();
      event.stopPropagation();
      prompt.value = '';
      prompt.dispatchEvent(new window.Event('input', { bubbles: true }));
      window.clawExtras.post(EXTRA, { type: 'run', name });
    },
    true,
  );

  refresh();
})();
