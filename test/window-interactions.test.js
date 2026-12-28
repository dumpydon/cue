const test = require('node:test');
const assert = require('node:assert/strict');
const { install } = require('../renderer/window-interactions');

// Exercise gesture ownership and cancellation independently of the OS mouse.
function harness({ platform = 'darwin', grant = async enabled => enabled } = {}) {
  const document = new EventTarget();
  const window = new EventTarget();
  const html = new EventTarget();
  const calls = [];
  const focusCalls = [];
  const listeners = {};
  let captured = null;
  html.dataset = {};
  html.style = { setProperty() {}, removeProperty() {} };
  html.setPointerCapture = id => { captured = id; };
  html.hasPointerCapture = id => captured === id;
  html.releasePointerCapture = () => { captured = null; };
  document.documentElement = html;
  const type = new EventTarget();
  const choice = { style: {}, showPopover() { this.open = true; }, hidePopover() { this.open = false; },
    contains: element => element === type, offsetWidth: 230, offsetHeight: 40 };
  document.getElementById = id => id === 'typing-choice' ? choice : type;
  window.innerWidth = 1200;
  document.elementFromPoint = () => ({ closest: () => null });
  window.getComputedStyle = target => ({ userSelect: target.selectable ? 'text' : 'none', overflowY: 'visible', overflowX: 'visible' });
  const cue = {
    platform,
    on: (channel, fn) => { listeners[channel] = fn; },
    setIgnoreMouse: value => calls.push(['ignore', value]),
    setKeyboardFocus: value => { focusCalls.push(value); return grant(value); },
    windowInteractionStart: value => calls.push(['start', value]),
    windowInteractionEnd: () => calls.push(['end'])
  };
  const api = install({ cue, document, window });
  function target({ control = false, selectable = false, editable = false, inputType = 'text',
    edge = null, surface = true, inert = false, disabled = false, readOnly = false, name, content = false } = {}) {
    return {
      selectable, disabled, readOnly, isContentEditable: content, isConnected: true,
      getClientRects: () => [{}],
      type: inputType, localName: name || (editable ? 'input' : 'div'),
      matches: selector => selector === ':disabled' && disabled,
      blur() { document.activeElement = null; },
      focus() { document.activeElement = this; },
      closest: selector => selector === '.window-resize-handle' ? (edge ? { dataset: { resize: edge } } : null)
        : selector === '[inert]' ? (inert ? {} : null)
        : selector.startsWith('button,') ? (control || editable || content ? {} : null) : surface ? { getBoundingClientRect: () => ({ right: 900 }) } : null,
      getBoundingClientRect: () => ({ right: 100, bottom: 100 }),
      scrollHeight: 0, clientHeight: 100, scrollWidth: 0, clientWidth: 100, parentElement: null
    };
  }
  function emit(type, props = {}, emitter = document) {
    const event = new Event(type, { cancelable: true });
    for (const [key, value] of Object.entries({ isTrusted: true, button: 0, pointerId: 1, target: target(), ...props })) {
      Object.defineProperty(event, key, { value });
    }
    emitter.dispatchEvent(event);
    if (type === 'pointerdown' && !event.defaultPrevented) document.activeElement = event.target;
    return event;
  }
  function offer(field = target({ editable: true })) {
    emit('pointerdown', { target: field });
    emit('pointerup', { target: field });
  }
  function edit() { offer(); emit('click', {}, type); }
  return { calls, focusCalls, api, emit, target, html, window, document, listeners, choice, type, offer, edit };
}

test('ordinary clicks on the composer and search never take the keyboard', () => {
  const h = harness();
  h.offer();
  h.offer();
  assert.ok(h.choice.open);
  h.emit('click', { isTrusted: false }, h.type);
  assert.deepEqual(h.focusCalls, []);
  h.emit('click', {}, h.type);
  h.emit('pointerdown', { target: h.target({ control: true }) });
  assert.deepEqual(h.focusCalls, [true, false]);
});

test('non-editable input types preserve passive focus', () => {
  const h = harness();
  h.emit('pointerdown', { target: h.target({ editable: true, inputType: 'checkbox' }) });
  h.emit('pointerup');
  h.emit('pointerdown', { target: h.target({ editable: true }) });
  assert.deepEqual(h.focusCalls, [], 'passive clicks require no keyboard IPC');
});

const settleFocus = () => new Promise(resolve => setImmediate(resolve));

test('only deliberate presses in writable fields can start a keyboard session', async () => {
  for (const props of [
    { disabled: true }, { readOnly: true }, { inert: true }, { name: 'select' },
    ...['button', 'checkbox', 'file', 'radio', 'range', 'color', 'submit'].map(inputType => ({ inputType }))
  ]) {
    const h = harness();
    h.emit('pointerdown', { target: h.target({ editable: true, ...props }) });
    assert.deepEqual(h.focusCalls, []);
    assert.equal(h.html.dataset.windowInteraction, undefined);
  }
  for (const event of [{ button: 2 }, { button: 1 }, { ctrlKey: true }, { isPrimary: false }, { isTrusted: false }]) {
    const h = harness();
    h.emit('pointerdown', { target: h.target({ editable: true }), ...event });
    assert.deepEqual(h.focusCalls, []);
  }
  for (const props of [{ name: 'textarea' }, { inputType: 'search' }, { inputType: 'password' },
    { inputType: 'number' }, { name: 'span', content: true }]) {
    const h = harness();
    const target = h.target({ editable: true, ...props });
    const down = h.emit('pointerdown', { target });
    assert.equal(down.defaultPrevented, true, 'unarmed field must not show a caret');
    assert.equal(h.html.dataset.windowInteraction, undefined);
    assert.equal(h.html.dataset.keyboardFocus, 'passive');
    h.emit('pointerup', { target });
    h.emit('click', {}, h.type);
    await settleFocus();
    assert.equal(h.html.dataset.keyboardFocus, 'editing');
    h.emit('pointerup');
    h.emit('pointerdown', { target });
    assert.deepEqual(h.focusCalls, [true], 'clicking to move the caret does not reactivate Cue');
  }
});

test('a late grant cannot resurrect a cancelled, hidden or blurred field', async () => {
  for (const type of ['pointercancel', 'visibilitychange', 'blur', 'focusout']) {
    let resolveGrant;
    const pending = new Promise(resolve => { resolveGrant = resolve; });
    const h = harness({ grant: enabled => enabled ? pending : Promise.resolve(false) });
    h.edit();
    h.emit('pointerdown', { target: h.target({ editable: true }) });
    h.document.hidden = type === 'visibilitychange';
    h.emit(type, {}, type === 'blur' ? h.window : h.document);
    resolveGrant(true);
    await settleFocus();
    assert.equal(h.html.dataset.keyboardFocus, 'passive', type);
    assert.deepEqual(h.focusCalls, [true, false]);
  }
});

test('returning keyboard ownership on press does not end a drag, resize or selection', async () => {
  for (const props of [{}, { edge: 'se' }, { selectable: true }]) {
    const h = harness();
    h.edit();
    await settleFocus();
    h.emit('pointerdown', { target: h.target(props) });
    h.emit('blur', {}, h.window);
    h.api.setIgnore(true);
    assert.deepEqual(h.focusCalls, [true, false]);
    assert.equal(h.calls.some(([name, value]) => name === 'end' || (name === 'ignore' && value)), false);
    h.emit('pointerup');
    assert.equal(h.calls.filter(([name]) => name === 'end').length, props.selectable ? 0 : 1);
  }
});

test('a stationary pointer is hit-tested on launch, reveal and layout changes', () => {
  const h = harness();
  h.document.elementFromPoint = x => h.target({ surface: x >= 100 });
  assert.deepEqual(h.calls, [['ignore', false]], 'never start by passing the first click through the panel');
  h.listeners['window:hit-test']({ clientX: 150, clientY: 40 });
  assert.equal(h.calls.length, 1, 'no redundant IPC for a visible target');
  h.listeners['window:hit-test']({ clientX: 60, clientY: 40 });
  assert.deepEqual(h.calls.at(-1), ['ignore', true], 'transparent gutter');
  h.document.elementFromPoint = () => h.target();
  h.api.refresh();
  assert.deepEqual(h.calls.at(-1), ['ignore', false], 'panel appeared under a stationary pointer');
  h.listeners['window:hit-test'](null);
  assert.deepEqual(h.calls.at(-1), ['ignore', true], 'outside the window');
});

test('text, controls, scrollbars and secondary clicks keep the press until release over a gap', () => {
  for (const kind of ['text', 'control', 'scrollbar', 'secondary']) {
    const h = harness();
    const target = h.target({ selectable: kind === 'text', control: kind === 'control' });
    if (kind === 'scrollbar') {
      target.scrollHeight = 300;
      h.window.getComputedStyle = () => ({ overflowY: 'auto' });
    }
    const button = kind === 'secondary' ? 2 : 0;
    h.document.elementFromPoint = x => x > 10 ? target : null;
    h.emit('mousemove', { clientX: 98, clientY: 20 });
    h.calls.length = 0;
    assert.equal(h.emit('pointerdown', { target, button, clientX: 98, clientY: 20 }).defaultPrevented, false);
    h.emit('pointermove', { clientX: 5, clientY: 5, buttons: 1 });
    h.emit('mousemove', { clientX: 5, clientY: 5, buttons: 0 });
    h.emit('pointerup', { pointerId: 2, clientX: 5, clientY: 5 });
    assert.deepEqual(h.calls, [], kind);
    h.emit('pointerup', { button, clientX: 5, clientY: 5 });
    assert.deepEqual(h.calls, [['ignore', true]], kind);
  }
});

test('an interrupted control press cannot leave a transparent gutter blocking the next click', () => {
  for (const type of ['pointercancel', 'blur', 'mouseup']) {
    const h = harness();
    h.emit('pointerdown', { target: h.target({ control: true }) });
    h.emit(type, { buttons: 0 }, type === 'blur' ? h.window : h.document);
    h.emit('mousemove', { clientX: 5, clientY: 5 });
    assert.deepEqual(h.calls, [['ignore', false], ['ignore', true]], type);
  }
});

test('background dragging holds pointer capture and blocks click-through until release', () => {
  const h = harness();
  assert.equal(h.emit('pointerdown').defaultPrevented, true);
  assert.equal(h.html.dataset.windowInteraction, 'drag');
  h.api.setIgnore(true);
  assert.deepEqual(h.calls, [['ignore', false], ['start', { kind: 'drag' }]]);
  h.emit('pointerup', { clientX: 0, clientY: 0 });
  assert.equal(h.html.dataset.windowInteraction, undefined);
  assert.deepEqual(h.calls.slice(-2), [['end'], ['ignore', true]]);
});

test('controls, selectable text, secondary clicks and transparent gaps never start a drag', () => {
  for (const props of [{ control: true }, { selectable: true }, { surface: false }]) {
    const h = harness();
    assert.equal(h.emit('pointerdown', { target: h.target(props) }).defaultPrevented, false);
    assert.equal(h.calls.some(call => call[0] === 'start'), false);
  }
  const h = harness();
  h.emit('pointerdown', { button: 2 });
  assert.equal(h.calls.some(call => call[0] === 'start'), false);
});

test('every resize handle starts a resize rather than moving the window', () => {
  for (const edge of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
    const h = harness();
    h.emit('pointerdown', { target: h.target({ edge }) });
    assert.deepEqual(h.calls.at(-1), ['start', { kind: 'resize', edge }]);
    h.emit('pointerup');
    assert.equal(h.calls.at(-1)[0], 'end');
  }
});

test('release, cancel, lost capture, blur, Escape and mouse-up fallback end a gesture exactly once', () => {
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur', 'keydown', 'mouseup']) {
    const h = harness();
    h.emit('pointerdown');
    const emitter = type === 'blur' ? h.window : type === 'lostpointercapture' ? h.html : h.document;
    h.emit(type, { key: 'Escape', buttons: 0 }, emitter);
    h.emit('pointerup');
    assert.equal(h.calls.filter(call => call[0] === 'end').length, 1, type);
    assert.equal(h.html.dataset.windowInteraction, undefined, type);
  }
});

test('queued forwarded mouse moves without button state cannot cancel a captured drag', () => {
  const h = harness();
  h.emit('pointerdown');
  h.emit('mousemove', { buttons: 0 });
  h.emit('pointermove', { buttons: 0 });
  assert.equal(h.calls.some(call => call[0] === 'end'), false);
  assert.equal(h.html.dataset.windowInteraction, 'drag');
  h.emit('pointerup');
  assert.equal(h.calls.at(-1)[0], 'end');
});

test('a second pointer cannot steal or end the active gesture', () => {
  const h = harness();
  h.emit('pointerdown');
  h.emit('pointerdown', { pointerId: 2 });
  h.emit('pointerup', { pointerId: 2 });
  assert.equal(h.calls.filter(call => call[0] === 'start').length, 1);
  assert.equal(h.calls.some(call => call[0] === 'end'), false);
  h.emit('pointerup');
  assert.equal(h.calls.at(-1)[0], 'end');
});
