const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { installOverlayFocus } = require('../src/overlay-focus');

function harness(platform = 'darwin', options = {}) {
  const calls = [];
  const state = { focused: false, visible: true };
  const app = {
    focus: options => calls.push({ appFocus: options.steal }),
    isHidden: () => !!state.hidden,
    setActivationPolicy: policy => calls.push(policy)
  };
  const window = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), { mainFrame: {}, isLoadingMainFrame: () => !!state.loading }),
    isFocused: () => state.focused,
    isVisible: () => state.visible,
    isMinimized: () => !!state.minimized,
    isDestroyed: () => !!state.destroyed,
    setFocusable: value => calls.push(value),
    focus() { calls.push('focus'); state.focused = !state.denied; },
    blur() { assert.fail('explicit blur interrupts mouse capture on macOS'); }
  });
  const event = { sender: window.webContents, senderFrame: window.webContents.mainFrame };
  const focus = installOverlayFocus({ app, window, platform, onInterrupt: () => calls.push('interrupt'), ...options });
  const request = (value, source = event) => focus.setKeyboardFocusEnabled(source, value);
  return { state, calls, window, focus, request, event };
}

test('disable activation before the first press and yield without disturbing the next gesture', () => {
  const { state, request, focus, calls, window } = harness();
  state.focused = true; // Electron can report local focus on a passive click.
  assert.equal(focus.ownsKeyboard(), false);
  request(false);
  assert.deepEqual(calls, ['prohibited']);
  assert.ok(request(true));
  assert.ok(request(true));
  assert.ok(focus.ownsKeyboard());
  request(false);
  window.emit('blur');
  assert.equal(focus.ownsKeyboard(), false);
  assert.deepEqual(calls, ['prohibited', 'accessory', true, { appFocus: true }, 'focus', false, 'prohibited']);
});

test('Uncanny Presence restores standard focus and cancels pending typing on mode changes', async () => {
  const saved = [];
  const { focus, calls, request, state } = harness('darwin', { savePresence: enabled => saved.push(enabled) });
  assert.equal(focus.presence, true);
  state.denied = true;
  const pending = request(true);
  assert.equal(focus.setPresence(false), false);
  assert.equal(await pending, false);
  assert.equal(request(true), false);
  assert.deepEqual(calls.slice(-2), [true, 'accessory']);
  assert.equal(focus.setPresence(true), true);
  assert.deepEqual(calls.slice(-2), [false, 'prohibited']);
  assert.deepEqual(saved, [false, true]);
});

test('saved off state survives startup and failed changes restore native focus policy', () => {
  const { focus, calls } = harness('darwin', {
    initialPresence: false, savePresence: () => { throw Error('disk full'); }
  });
  assert.equal(focus.presence, false);
  assert.throws(() => focus.setPresence('true'), /Invalid/);
  assert.throws(() => focus.setPresence(true), /disk full/);
  assert.equal(focus.presence, false);
  assert.deepEqual(calls, ['accessory', false, 'prohibited', true, 'accessory']);
});

test('another window, subframe, invalid payload and unavailable overlays cannot start editing', () => {
  const { request, event, state, calls } = harness();
  assert.equal(request(true, { ...event, sender: {} }), false);
  assert.equal(request(true, { ...event, senderFrame: {} }), false);
  for (const value of ['yes', 1, {}, null]) assert.equal(request(value), false);
  for (const prop of ['minimized', 'hidden', 'loading', 'destroyed']) {
    state[prop] = true;
    assert.equal(request(true), false);
    state[prop] = false;
  }
  state.visible = false;
  assert.equal(request(true), false);
  assert.deepEqual(calls, ['prohibited']);
});

test('external blur, hide, minimize, navigation, crash and a refused focus request all disarm the overlay', async () => {
  for (const name of ['blur', 'hide', 'minimize', 'did-start-loading', 'render-process-gone']) {
    const { window, request, calls, focus } = harness();
    request(true);
    const emitter = ['blur', 'hide', 'minimize'].includes(name) ? window : window.webContents;
    emitter.emit(name);
    assert.equal(focus.ownsKeyboard(), false);
    assert.deepEqual(calls.slice(-3), [false, 'prohibited', 'interrupt'], name);
  }
  const { state, request, calls } = harness();
  state.denied = true;
  assert.equal(await request(true), false);
  assert.deepEqual(calls.slice(-2), [false, 'prohibited']);
});

test('macOS can acknowledge typing asynchronously and a cancelled grant stays cancelled', async () => {
  const { state, window, request } = harness();
  state.denied = true;
  const first = request(true);
  request(false);
  const second = request(true);
  state.focused = true;
  window.emit('focus');
  assert.equal(await first, false);
  assert.equal(await second, true);
});

test('only an explicit permission window or attached sheet keeps accessory mode during review', () => {
  const { request, focus, calls, window } = harness();
  focus.setPermissionReview(true);
  window.emit('sheet-begin');
  assert.deepEqual(calls.at(-1), { appFocus: true });
  focus.setPermissionReview(false);
  assert.equal(request(true), false);
  window.emit('sheet-end');
  assert.equal(calls.at(-1), 'prohibited');
  assert.deepEqual(calls.filter(name => typeof name === 'string' && name !== 'interrupt'),
    ['prohibited', 'accessory', 'prohibited']);
});

test('other platforms keep normal focus, blur and shortcut handling', () => {
  for (const platform of ['win32', 'linux']) {
    const { window, calls, state, request, focus } = harness(platform);
    state.focused = true;
    assert.ok(focus.ownsKeyboard());
    assert.equal(request(true), false);
    window.emit('blur');
    assert.deepEqual(calls, ['interrupt']);
  }
});
