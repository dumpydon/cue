// Run explicitly on an idle, unlocked Mac: electron scripts/smoke-macos-focus.cjs
// Posts real mouse and key events between two disposable test apps. No TCC
// prompts, screen capture, real clipboard writes, provider calls or user profile.
const { app, clipboard, desktopCapturer, dialog, globalShortcut, session, systemPreferences } = require('electron');
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { setTimeout: delay } = require('node:timers/promises');

assert.equal(process.platform, 'darwin');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-focus-'));
process.once('exit', () => fs.rmSync(profile, { recursive: true, force: true }));
app.setPath('userData', profile);
const downloads = fs.mkdtempSync(path.join(profile, 'downloads-'));
app.setPath('downloads', downloads);
process.env.LOCALAPPDATA = profile;
// Activating the standalone test app can move macOS out of a full-screen
// Space. Keep the disposable overlay on the test app's desktop throughout.
fs.writeFileSync(path.join(profile, 'cue-data.json'), JSON.stringify({ onboarded: true, windowWidth: 810, followAllWorkspaces: true }));
systemPreferences.getMediaAccessStatus = () => 'granted';
systemPreferences.askForMediaAccess = desktopCapturer.getSources = () => assert.fail('Unexpected capture');
globalShortcut.register = () => false;
require('../src/applink').startAppLink = () => {};
require('../src/model-catalog').createModelCatalog = () => ({ get: async () => ({ models: [] }) });
require('../src/llm').createLLM = () => assert.fail('Unexpected provider request');
let copied;
clipboard.writeText = text => { copied = text; };
app.whenReady().then(() => session.defaultSession.webRequest.onBeforeRequest(
  { urls: ['http://*/*', 'https://*/*'] }, (_, done) => done({ cancel: true })));

async function until(check, label) {
  const deadline = Date.now() + 3000;
  do {
    if (await check()) return;
    await delay(20);
  } while (Date.now() < deadline);
  throw Error('Timed out waiting for ' + label);
}

let fixture;
const deadline = setTimeout(() => exit(Error('Focus smoke timed out')), 45000);
function exit(error) {
  clearTimeout(deadline);
  fixture?.stdin.end();
  if (error) console.error(error);
  app.exit(error ? 1 : 0);
}

async function run(win) {
  const wc = win.webContents;
  const js = source => wc.executeJavaScript(source);
  await until(() => js('!!document.querySelector(".chat-empty")'), 'Cue');
  const executable = path.join(profile, 'fixture');
  execFileSync('xcrun', ['clang', '-fobjc-arc', '-framework', 'Cocoa', '-framework', 'CoreGraphics',
    path.join(__dirname, 'macos-focus-fixture.m'), '-o', executable]);
  fixture = spawn(executable, [win.getMediaSourceId().split(':')[1]], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: fixture.stdout })[Symbol.asyncIterator]();
  async function command(action, x = 0, y = 0) {
    fixture.stdin.write([action, x, y].join(' ') + '\n');
    const { value } = await lines.next();
    assert.ok(value, 'Fixture stopped during ' + action + '. Check event access and window ownership.');
    return value;
  }
  async function status() {
    const [active, losses, keys] = (await command('status')).split(' ').map(Number);
    return { active, losses, keys };
  }
  async function point(selector, fx = .5, fy = .5) {
    const rect = await js('document.querySelector(' + JSON.stringify(selector) + ').getBoundingClientRect().toJSON()');
    assert.ok(rect.width && rect.height, 'Visible control ' + selector);
    const bounds = win.getContentBounds();
    const x = Math.round(bounds.x + rect.left + rect.width * fx);
    const y = Math.round(bounds.y + rect.top + rect.height * fy);
    await command('move', x, y);
    await delay(80);
    return { x, y };
  }
  async function press(selector, dx = 0, dy = 0, fx, fy) {
    const { x, y } = await point(selector, fx, fy);
    await until(async () => {
      if (await command('down', x, y) === 'ok') return true;
      await command('move', x, y);
      return false;
    }, 'unobstructed overlay at ' + selector);
    try {
      await delay(90);
      if (dx || dy) {
        await command('drag', x + dx, y + dy);
        await delay(90);
      }
    } finally { await command('up', x + dx, y + dy); }
    await delay(90);
  }
  const mode = () => js('document.documentElement.dataset.keyboardFocus');
  async function passive(losses) {
    // An inactive Electron window can report local focus. The independent
    // application's key status, resignation count and received key are decisive.
    await until(async () => (await status()).active && !win.isFocusable(), 'passive Cue');
    const state = await status();
    assert.equal(state.losses, losses, 'underlying key window must never resign, even transiently');
    assert.equal(await mode(), 'passive');
    assert.equal(await js('document.querySelector("#composer").classList.contains("focused")'), false);
    await command('fixtureKey');
    await until(async () => (await status()).keys === state.keys + 1, 'key delivered underneath');
  }
  async function edit(selector) {
    const value = () => js('document.querySelector(' + JSON.stringify(selector) + ').value');
    const before = await value();
    const losses = (await status()).losses;
    await press(selector);
    await passive(losses);
    assert.equal(await value(), before, 'typing still goes to the foreground app');
    await press('#type-in-cue');
    await until(async () => win.isFocused() && (await mode()) === 'editing', 'opt-in typing in ' + selector);
    await command('cueKey');
    await until(async () => (await value()).length === before.length + 1, 'character in ' + selector);
  }

  await until(async () => (await status()).active, 'foreground test window');
  await delay(600); // Allow a Space switch to settle before moving the pointer.
  const initial = (await status()).losses;
  await passive(initial);
  await press('#hide-btn');
  assert.ok(await js('document.querySelector("#panel-wrap").classList.contains("collapsed")'));
  await press('#hide-btn');
  await press('#chat-sidebar-toggle');
  assert.equal(await js('document.querySelector("#chat-sidebar").hidden'), false);
  assert.equal(await js('document.activeElement.id === "sidebar-search"'), false);
  await press('#sidebar-new-chat');
  await until(() => js('!!document.querySelector(".library-item")'), 'first chat');
  await press('#sidebar-new-chat');
  await until(() => js('document.querySelectorAll(".library-item").length === 2'), 'second chat');
  await press('.library-row:not(.selected) .library-item');
  await passive(initial);
  await edit('#sidebar-search');
  await press('#chat-sidebar-close');
  await passive(initial + 1);
  await edit('#input');
  assert.ok(await js('document.querySelector("#composer").classList.contains("focused")'));
  const before = win.getBounds();
  await press('#toolbar .tb-divider', 24, 16);
  assert.equal(win.getBounds().x, before.x + 24, 'first drag after typing');
  await passive(initial + 2);
  await press('.resize-e', 18, 0);
  assert.equal(win.getBounds().width, before.width + 18);
  await passive(initial + 2);
  await edit('#input');
  await command('activate');
  await passive(initial + 3);
  await press('#hide-btn');
  await press('#hide-btn');
  await passive(initial + 3);
  assert.equal(await js('document.querySelector("#input").value.length'), 2);
  await js(`(() => {
    const feed = document.querySelector('#messages');
    feed.innerHTML = '<div class="ai-text"><p>Selectable content for the foreground test.</p></div>';
    const row = feed.querySelector('p');
    for (let i = 0; i < 35; i++) row.after(row.cloneNode(true));
    feed.scrollTop = 0;
  })()`);
  const scrollPoint = await point('#messages');
  await command('scroll', scrollPoint.x, scrollPoint.y);
  await until(() => js('document.querySelector("#messages").scrollTop > 0'), 'scrolling');
  await js('document.querySelector("#messages").scrollTop = 0');
  await press('.ai-text p', 100, 0, .02, .5);
  const selection = await js('getSelection().toString()');
  assert.ok(selection.length > 2, 'real pointer drag selects text');
  await passive(initial + 3);
  const location = await point('.ai-text p', .05, .5);
  await command('right', location.x, location.y);
  await until(() => js('!!document.querySelector("#copy-selection:popover-open")'), 'selection menu');
  await press('#copy-selection');
  await until(() => copied === selection, 'passive context menu copy');
  await passive(initial + 3);
  await press('#attachment-add');
  await until(() => js('!!document.querySelector("#cue-files[open] .cue-folder")'), 'passive file chooser');
  await passive(initial + 3);
  await press('#cue-files-close');
  await passive(initial + 3);
  const png = await js('document.createElement("canvas").toDataURL().split(",")[1]');
  fs.writeFileSync(path.join(downloads, 'sample.png'), Buffer.from(png, 'base64'));
  await press('#attachment-add');
  await press('#cue-files-list .cue-folder');
  await until(() => js('!!document.querySelector("#cue-files-list button:not(.cue-folder)")'), 'file listing');
  await press('#cue-files-list button:not(.cue-folder)');
  await until(() => js('!!document.querySelector(".attachment-open:not(:disabled)")'), 'selected image ready');
  await press('.attachment-remove');
  await passive(initial + 3);

  await js(`new Promise(resolve => document.createElement('canvas').toBlob(blob => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], 'sample.png', { type: 'image/png' }));
    const input = document.querySelector('#attachment-file');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
    resolve();
  }))`);
  await until(() => js('!!document.querySelector(".attachment-open:not(:disabled)")'), 'image ready');
  await press('.attachment-open');
  assert.ok(await js('document.querySelector("#answer-image-viewer").open'));
  await press('#answer-image-close');
  assert.ok(await js('document.activeElement.matches(".attachment-open")'));
  await press('.attachment-remove');
  assert.ok(await js('document.querySelector("#attachment-preview").hidden'));
  assert.equal(await js('document.querySelector("#input").value.length'), 2);
  await passive(initial + 3);
  await edit('#input');
  wc.send('hide:toggle', {});
  await passive(initial + 4);
  await press('#hide-btn');
  await edit('#input');
  win.hide();
  await passive(initial + 5);
  win.showInactive();
  await press('#chat-sidebar-toggle');
  await passive(initial + 5);
  await edit('#sidebar-search');
  const reload = new Promise(resolve => wc.once('did-finish-load', resolve));
  wc.reload();
  await reload;
  await passive(initial + 6);
  await js(`(() => {
    const field = document.createElement('input');
    field.id = 'test-editor';
    document.querySelector('#messages').prepend(field);
  })()`);
  await edit('#test-editor');
  await js('document.querySelector("#test-editor").remove()');
  await passive(initial + 7);
  const picker = dialog.showOpenDialog(win, {
    title: 'Cue test picker', defaultPath: profile, properties: ['openFile']
  });
  await until(async () => (await status()).losses === initial + 8, 'file picker activation');
  await delay(400); // Allow the native sheet presentation to finish.
  await command('cueEscape');
  assert.ok((await picker).canceled, 'the native picker receives Escape');
  await passive(initial + 8);
  console.log('PASS: continuous macOS key ownership, typing, sidebar, threads, drag, resize, scrolling, selection and Copy, previews, draft, focus return, collapse, hide, reload, field removal and native sheets.');
}

app.once('browser-window-created', (_, win) => {
  win.webContents.once('did-finish-load', () => run(win).then(() => exit(), exit));
});
require('../main');
