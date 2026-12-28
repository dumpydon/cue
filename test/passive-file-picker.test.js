const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createFilePicker } = require('../src/passive-file-picker');

async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cue-picker-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { root, picker: createFilePicker(() => root) };
}

test('only listed files for the current purpose are selectable, with no hidden or symlink entries', async t => {
  const { root, picker } = await setup(t);
  const view = await picker.open('attachment');
  assert.equal(view.rows.length, 4);
  assert.equal(JSON.stringify(view).includes(root), false);
  await fs.writeFile(path.join(root, 'test.PNG'), 'fixture');
  await fs.writeFile(path.join(root, '.private.pdf'), 'hidden');
  await fs.writeFile(path.join(root, 'test.txt'), 'other');
  await fs.symlink(path.join(root, 'test.txt'), path.join(root, 'link.jpg'));
  const page = await picker.select(view.id, 0);
  assert.deepEqual(page.rows, [{ name: 'test.PNG', directory: false }]);
  await assert.rejects(picker.select(view.id, 0));
  await assert.rejects(picker.select(page.id, '../test.txt'));
  const selected = await picker.select(page.id, 0);
  assert.equal(selected.bytes.toString(), 'fixture');
  await assert.rejects(picker.select(page.id, 0));
});

test('picker selections are single use, scoped by import type and invalidated on close', async t => {
  const { root, picker } = await setup(t);
  await fs.writeFile(path.join(root, 'test.md'), 'fixture');
  const home = await picker.open('modes');
  const files = await picker.select(home.id, 1);
  const selected = await picker.select(files.id, 0);
  assert.throws(() => picker.consume('model', selected.token));
  assert.equal(picker.consume('modes', selected.token), await fs.realpath(path.join(root, 'test.md')));
  assert.throws(() => picker.consume('modes', selected.token));
  const again = await picker.open('modes');
  picker.reset();
  await assert.rejects(picker.select(again.id, 0));
});

test('refuses oversized or changed files before passing any bytes to the overlay', async t => {
  const { root, picker } = await setup(t);
  const file = path.join(root, 'large.pdf');
  await fs.writeFile(file, '');
  await fs.truncate(file, 15_000_001);
  const view = await picker.open('attachment');
  const page = await picker.select(view.id, 0);
  await assert.rejects(picker.select(page.id, 0), /15 MB/);
});
