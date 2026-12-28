// On macOS a window can be unable to become key and still activate its
// application. Keep *both* disabled before the first passive mouse-down.
// The policy is app-wide, so allow explicit native sheets and permission review.
function installOverlayFocus({ app, window, platform = process.platform, onInterrupt,
  initialPresence = true, savePresence = () => {} }) {
  const mac = platform === 'darwin';
  let presence = mac && initialPresence !== false;
  let editing = false;
  let pending = null;
  let sheet = false;
  let reviewing = false;
  let policy;

  function syncPolicy() {
    if (!mac) return;
    const next = !presence || editing || sheet || reviewing ? 'accessory' : 'prohibited';
    if (next === policy) return;
    app.setActivationPolicy(next);
    policy = next;
  }

  function release() {
    if (!editing) return;
    // Disabling focusability alone leaves the application active. Changing
    // policy hands the keyboard back. Explicit BrowserWindow.blur() on this
    // Electron version hides and re-shows the window, cancelling the drag.
    editing = false;
    pending?.finish(false);
    if (!window.isDestroyed()) window.setFocusable(false);
    syncPolicy();
  }

  // Electron can report a local focus event while the foreground application
  // still owns the keyboard. Never send a draft on that signal alone.
  function ownsKeyboard() {
    return (!presence || editing) && !window.isDestroyed() && window.isFocused();
  }

  function setPresence(enabled) {
    if (!mac || typeof enabled !== 'boolean' || window.isDestroyed()) throw Error('Invalid Uncanny Presence setting.');
    if (enabled === presence) return presence;
    const previous = presence;
    release();
    try {
      presence = enabled;
      window.setFocusable(!presence);
      syncPolicy();
      savePresence(enabled);
      return presence;
    } catch (error) {
      presence = previous;
      window.setFocusable(!presence);
      syncPolicy();
      throw error;
    }
  }

  function setKeyboardFocusEnabled(event, enabled) {
    if (!presence || window.isDestroyed() || event.sender !== window.webContents ||
        event.senderFrame !== event.sender.mainFrame || typeof enabled !== 'boolean') return false;
    if (!enabled) { release(); return false; }
    if (sheet || reviewing || app.isHidden() || !window.isVisible() || window.isMinimized()
        || window.webContents.isLoadingMainFrame()) return false;
    if (!editing) {
      editing = true;
      syncPolicy();
      window.setFocusable(true);
      // A key window alone can leave typing in the previous application.
      // Activate Cue only in response to the explicit Type in Cue action.
      app.focus({ steal: true });
      window.focus();
    }
    if (window.isFocused()) return true;
    // Activation can finish after focus() returns. Never acknowledge a request
    // on the strength of a timer alone, or let it outlive the current edit.
    if (pending) return pending.promise;
    let finish;
    const promise = new Promise(resolve => {
      const confirm = () => finish(ownsKeyboard());
      const timeout = setTimeout(release, 600);
      finish = granted => {
        clearTimeout(timeout);
        window.removeListener('focus', confirm);
        pending = null;
        resolve(granted);
      };
      window.once('focus', confirm);
    });
    pending = { promise, finish };
    return promise;
  }

  function interrupt() {
    release();
    onInterrupt();
  }
  window.on('blur', () => {
    if (!presence || editing) interrupt();
  });
  for (const event of ['hide', 'minimize', 'closed']) window.on(event, interrupt);
  for (const event of ['did-start-loading', 'render-process-gone']) window.webContents.on(event, interrupt);
  window.on('sheet-begin', () => {
    sheet = true;
    interrupt();
    syncPolicy();
    // File pickers are separate native dialogs. Without activation a visible
    // picker sends typing (including Escape) to the app underneath instead.
    // Keep the overlay itself non-focusable throughout the sheet.
    if (mac) app.focus({ steal: true });
  });
  window.on('sheet-end', () => { sheet = false; syncPolicy(); });

  function setPermissionReview(open) {
    reviewing = open;
    if (open) interrupt();
    syncPolicy();
  }

  syncPolicy();
  return { setKeyboardFocusEnabled, setPermissionReview, ownsKeyboard, setPresence,
    get presence() { return presence; } };
}

module.exports = { installOverlayFocus };
