// The page may request a picker, but only trusted clicks inside the isolated
// preload can navigate folders. Never expose file listing or path APIs.
function createPicker({ window, ipcRenderer }) {
  const { document } = window;
  const get = id => document.getElementById('cue-files' + id);
  const invoke = (...args) => ipcRenderer.invoke('files:picker', ...args);

  return async function pick(kind) {
    const dialog = get('');
    if (!dialog || dialog.open) return null;
    const list = get('-list'), back = get('-back'), status = get('-status');
    const controller = new window.AbortController();
    const { signal } = controller;
    const listen = (element, fn) => element.addEventListener('click', e => {
      if (e.isTrusted && dialog.open) fn(e);
    }, { signal });
    let view, busy = false;
    return new Promise(resolve => {
      function finish(result) {
        controller.abort();
        if (dialog.open) dialog.close();
        list.replaceChildren();
        if (!result?.token) void invoke('close').catch(() => {});
        resolve(result);
      }

      async function navigate(index) {
        if (busy) return;
        busy = true;
        status.textContent = 'Opening…';
        let next;
        try {
          next = index === undefined ? await invoke('open', kind) : await invoke('select', view.id, index);
        } catch { next = { error: 'Could not open this item.' }; }
        if (signal.aborted) return;
        busy = false;
        if (next.error) {
          status.textContent = next.error;
          back.hidden = false;
          view = null;
          list.replaceChildren();
          return;
        }
        if (next.token || next.bytes) { finish(next); return; }
        view = next;
        get('-title').textContent = view.title;
        back.hidden = !view.back;
        status.textContent = view.rows.length ? 'Keyboard stays in your other app.' : 'No supported files here.';
        list.replaceChildren();
        list.scrollTop = 0;
        appendRows(0);
      }

      function appendRows(start) {
        const end = Math.min(start + 60, view.rows.length);
        for (let i = start; i < end; i++) {
          const { name, directory } = view.rows[i];
          const row = document.createElement('button');
          row.type = 'button';
          row.textContent = name;
          row.title = name;
          if (directory) row.className = 'cue-folder';
          row.addEventListener('click', event => {
            if (event.isTrusted && row.isConnected && dialog.open) void navigate(i);
          });
          list.append(row);
        }
        if (end < view.rows.length) {
          const more = document.createElement('button');
          more.type = 'button';
          more.textContent = 'Show more';
          more.onclick = () => { more.remove(); appendRows(end); };
          list.append(more);
        }
      }

      listen(back, () => navigate(view ? 'back' : undefined));
      listen(get('-close'), () => finish(null));
      listen(get('-native'), () => finish({ native: true }));
      listen(dialog, event => { if (event.target === dialog) finish(null); });
      dialog.addEventListener('close', () => finish(null), { signal });
      dialog.showModal();
      void navigate();
    });
  };
}

module.exports = { createPicker };
