const test = require('node:test');
const assert = require('node:assert/strict');
const { create } = require('../renderer/chat-reading-position');

// Synthetic layout only. Like the DOM, the collection survives a feed rebuild
// and scrollTop is clamped to the available range.
function feed() {
  const groups = [];
  let top = 0;
  const pane = {
    offsetTop: 12, clientWidth: 400, clientHeight: 150,
    getElementsByClassName: () => groups,
    get scrollTop() { return top; },
    set scrollTop(value) { top = Math.max(0, Math.min(value, this.scrollHeight - this.clientHeight)); }
  };
  const reading = create(pane);
  function layout(offset, heights = [100, 100, 100, 100, 100]) {
    let y = offset ? 40 : 0; // Load earlier control
    groups.length = 0;
    for (const height of heights) {
      groups.push({ dataset: { exchangeId: String(offset + groups.length) }, offsetTop: pane.offsetTop + y, offsetHeight: height });
      y += height;
    }
    pane.scrollHeight = y;
    pane.scrollTop = 0;
  }
  layout(0);
  return { pane, groups, layout, reading };
}

test('first visits follow latest, revisits retain independent positions including zero', () => {
  const { pane, reading } = feed();
  reading.restore('a', 0);
  assert.equal(pane.scrollTop, 350);
  pane.scrollTop = 123.5;
  reading.remember('a', 0, false);
  reading.restore('b', 0);
  assert.equal(pane.scrollTop, 350);
  pane.scrollTop = 0;
  reading.remember('b', 0, false);
  reading.restore('a', 0);
  assert.equal(pane.scrollTop, 123.5);
  reading.restore('b', 0);
  assert.equal(pane.scrollTop, 0);
});

test('following latest clears a previous anchor without measuring groups as answers grow', () => {
  const { pane, groups, reading } = feed();
  pane.scrollTop = 100;
  reading.remember('a', 0, false);
  for (const group of groups) {
    Object.defineProperty(group, 'offsetTop', { get() { assert.fail('unexpected group layout read'); } });
  }
  pane.scrollTop = 345;
  reading.remember('a', 0, true);
  pane.scrollHeight += 200;
  reading.restore('a', 0);
  assert.equal(pane.scrollTop, 550);
});

test('an exchange keeps its inset across reflow, a different page start and a taller draft', () => {
  const { pane, layout, reading } = feed();
  pane.scrollTop = 225;
  reading.remember('a', 0, false);
  pane.clientWidth = 240;
  pane.clientHeight = 100;
  pane.offsetTop = 25;
  layout(1, [180, 130, 200, 200]);
  reading.restore('a', 1);
  assert.equal(pane.scrollTop, 40 + 180 + 25);
  layout(1, [120, 20, 200, 200]);
  reading.restore('a', 1);
  assert.equal(pane.scrollTop, 40 + 120, 'a shorter exchange stays in view');
});

test('a missing exchange falls back to the previous scroll distance', () => {
  const { pane, groups, layout, reading } = feed();
  pane.scrollTop = 125;
  reading.remember('a', 0, false);
  layout(0, [200, 100, 100, 100]);
  groups[1].dataset.exchangeId = 'replacement';
  reading.restore('a', 0);
  assert.equal(pane.scrollTop, 125);
});

test('hidden panels and a scroll before the reveal resize do not overwrite a visible position', () => {
  const { pane, reading } = feed();
  pane.scrollTop = 175;
  reading.remember('a', 0, false);
  pane.clientHeight = 0;
  pane.scrollTop = 0;
  reading.remember('a', 0, true);
  reading.restore('b', 0);
  reading.restore('a', 0);
  assert.equal(pane.scrollTop, 0);
  pane.clientHeight = 150;
  reading.remember('a', 0, false);
  reading.restore('a', 0);
  assert.equal(pane.scrollTop, 175);
});

test('an older anchor survives intermediate pages until it loads or the reader scrolls away', () => {
  const { pane, layout, reading } = feed();
  pane.scrollTop = 135;
  reading.remember('a', 0, false);
  for (const offset of [6, 3]) {
    layout(offset);
    reading.restore('a', offset);
    assert.equal(pane.scrollTop, 0);
    reading.remember('a', offset, false);
    assert.equal(reading.needsEarlier('a', offset), true);
  }
  layout(0);
  reading.restore('a', 0);
  assert.equal(pane.scrollTop, 135);

  layout(3);
  reading.restore('a', 3);
  pane.scrollTop = 80;
  reading.remember('a', 3, false);
  assert.equal(reading.needsEarlier('a', 3), false);
  layout(0);
  reading.restore('a', 0);
  assert.equal(pane.scrollTop, 340);
});

test('only the 64 most recently saved positions are retained', () => {
  const { pane, reading } = feed();
  pane.scrollTop = 10;
  for (let i = 0; i < 64; i++) reading.remember(String(i), 0, false);
  reading.remember('0', 0, false);
  reading.remember('64', 0, false);
  reading.restore('1', 0);
  assert.equal(pane.scrollTop, 350);
  reading.restore('0', 0);
  assert.equal(pane.scrollTop, 10);
});
