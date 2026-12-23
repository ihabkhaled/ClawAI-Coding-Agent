/* editor-readers: asks the host to offer what can be attached. The host shows the choice and reads. */
/* global document, window */

(() => {
  const byId = (id) => document.querySelector(`#${id}`);
  const attach = byId('editorReadersAttach');
  const files = byId('attachmentButton');
  if ([attach, files].includes(null) || window.clawExtras === undefined) return;

  attach.addEventListener('click', () => {
    window.clawExtras.post('editor-readers', { type: 'attach' });
  });
  files.after(attach);
})();
