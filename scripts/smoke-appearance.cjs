// Real Cue renderer, IPC and durable settings in a disposable profile. No capture or provider requests.
const { app, systemPreferences, desktopCapturer, globalShortcut, screen, session } = require('electron');
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-appearance-'));
app.setPath('userData', profile); process.env.LOCALAPPDATA = profile;
fs.writeFileSync(path.join(profile, 'cue-data.json'), JSON.stringify({ onboarded: true, provider: 'openai', apiKeys: { openai: 'synthetic-only' }, screenShareProtection: false }));
const fixture = require('../src/chat-store').createChatStore({ directory: path.join(profile, 'chats') });
const chat = fixture.create(); fixture.rename(chat.id, 'LeetCode practice');
for (let i = 0; i < 24; i++) {
  const ref = fixture.begin({ user: i === 0 ? 'I prefer recursive dynamic programming. Can you explain the trade-off with memoization?' : 'How do we solve practice problem ' + (i + 1) + '?', mode: 'ask', scope: 'general' });
  fixture.finish(ref, { answer: '## A clear starting point\n\nUse a **small worked example**, then explain the invariant. Keep the answer focused on the question.\n\n```python\nfrom functools import cache\n\n@cache\ndef solve(i):\n    if i <= 1:\n        return i\n    return solve(i - 1) + solve(i - 2)\n```\n\nTime is **O(n)** with memoization. Space is **O(n)**.\n\n| Approach | Time | Space |\n| --- | --- | --- |\n| Recursion with memoization | O(n) | O(n) |' });
}
fixture.flush();
systemPreferences.getMediaAccessStatus = () => 'denied';
systemPreferences.askForMediaAccess = () => { throw Error('Physical capture permissions forbidden'); };
desktopCapturer.getSources = () => { throw Error('Physical capture forbidden'); };
globalShortcut.register = () => false; globalShortcut.unregister = () => {}; globalShortcut.unregisterAll = () => {};
require('../src/model-catalog').createModelCatalog = () => ({ get: async () => ({ models: [], live: false }) });
let requests = 0, rejectSave = false;
require('../src/llm').createLLM = () => ({ ready: true, provider: 'openai', model: 'synthetic', async stream() { requests++; throw Error('Appearance must not call a model'); } });
const store = require('../src/store'), realSet = store.setSettings;
store.setSettings = patch => { if (rejectSave && 'appearanceTheme' in patch) throw Error('Synthetic appearance save failure'); return realSet(patch); };
const link = require('../vendor/app-link'), Base = link.AppLinkServer;
link.AppLinkServer = class extends Base { constructor(options) { super({ ...options, appId: options.appId + '.appearance-' + process.pid }); } };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, label) { for (let i = 0; i < 250; i++) { if (await check()) return; await pause(20); } throw Error('Timed out: ' + label); }
const timer = setTimeout(() => fail(Error('Appearance regression timed out')), 70000);
function fail(error) { clearTimeout(timer); console.error(error); app.exit(1); }
process.on('uncaughtException', fail); process.on('unhandledRejection', fail);
process.on('exit', () => fs.rmSync(profile, { recursive: true, force: true }));
app.on('browser-window-created', (_, win) => {
  win.hide(); win.show = () => {}; win.showInactive = () => {}; win.focus = () => {};
  win.webContents.setBackgroundThrottling(false);
  win.webContents.once('did-finish-load', async () => {
    if (!win.webContents.getURL().endsWith('/renderer/index.html')) return;
    const wc = win.webContents, js = code => wc.executeJavaScript(code, true);
    const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const output = path.resolve('.cache/codex-appearance-qa'); fs.mkdirSync(output, { recursive: true });
    const saved = () => JSON.parse(fs.readFileSync(path.join(profile, 'cue-data.json')));
    const color = selector => js(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).backgroundColor`);
    async function choose(id) {
      const modelNotices = await js('window.__appearanceModelNotices || 0');
      await click('#theme-btn');
      assert(await js('document.querySelector("#theme-menu").matches(":popover-open")'));
      await click('[data-theme-choice="' + id + '"]');
      await until(() => js('!document.querySelector("#theme-btn").disabled'), 'appearance save settles');
      await js('document.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity).forEach(a => a.finish())');
      assert.equal(await js('window.__appearanceModelNotices || 0'), modelNotices, 'appearance saves do not refresh the model pipeline');
    }
    async function shot(name) {
      await js('document.querySelector("#messages").scrollTop = 0;document.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity).forEach(a => a.finish())');
      await pause(80);
      const bounds = win.getBounds();
      fs.writeFileSync(path.join(output, name + '.png'), (await wc.capturePage({ x: 300, y: 0, width: bounds.width - 600, height: bounds.height })).toPNG());
    }
    try {
      const external = [];
      session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => { external.push(details.url); callback({ cancel: true }); });
      await until(() => js('document.querySelectorAll(".response-group").length === 24 && !!window.CueMeetingModeUI'), 'saved thread restored');
      await js('window.__appearanceModelNotices = 0;window.cue.on("models:changed", () => { window.__appearanceModelNotices++; });true');
      win.setBounds(require('../src/window-geometry').restoreBounds({ windowWidth: 1080, windowHeight: 800 }, screen.getPrimaryDisplay().workArea));
      await click('#chat-sidebar-toggle');
      assert.deepEqual(await js('[...document.querySelectorAll("#theme-menu [role=menuitemradio]")].map(e=>e.textContent.replace("✓", "").trim())'), [
        'Cue Original', 'Codex Light Dark', 'Codex Dark', 'Codex Light', 'Very Light Gray', 'Very Light Gray and Pink',
      ]);
      await until(() => js('!document.querySelector("#chat-sidebar").hidden && !document.querySelector("#conversation-rail").hidden'), 'sidebar and rail ready');
      assert.equal(await js('document.documentElement.dataset.cueTheme'), 'codex-gray', 'first launch uses Codex Light Dark');
      assert.equal(await js('document.querySelector("#theme-menu [aria-checked=true]").dataset.themeChoice'), 'codex-gray');
      assert.equal(await color('#panel'), 'rgb(45, 45, 45)');
      assert.equal(await js(`getComputedStyle(document.querySelector('#toolbar'),
        document.documentElement.classList.contains('incognito-mode') ? '::after' : null).backgroundColor`), 'rgb(51, 51, 51)');
      await choose('original');
      assert.equal(saved().appearanceTheme, 'original', 'Cue Original remains selectable');
      assert.equal(await color('#panel'), 'rgb(63, 54, 66)');
      assert.equal(await color('.user-message-body'), 'rgb(60, 131, 245)');
      await shot('original');
      await choose('codex-dark');
      assert.equal(saved().appearanceTheme, 'codex-dark');
      assert.equal(await color('#panel'), 'rgb(24, 24, 24)');
      assert.equal(await color('#chat-sidebar'), 'rgb(29, 30, 30)');
      assert.equal(await color('.user-message-body'), 'rgb(135, 62, 96)');
      assert.equal(await js('getComputedStyle(document.querySelector(".ai-text")).color'), 'rgb(255, 255, 255)');
      assert.equal(await js('getComputedStyle(document.querySelector(".act-primary")).color'), 'rgb(248, 166, 200)');
      assert.equal(await js('getComputedStyle(document.querySelector(".theme-glyph")).maskMode'), 'luminance');
      assert.equal(await js('getComputedStyle(document.querySelector(".theme-glyph")).width'), '20px');
      assert.notEqual(await js('getComputedStyle(document.querySelector(".theme-glyph")).filter'), 'none');
      await shot('codex-dark');
      await choose('codex-gray');
      assert.equal(saved().appearanceTheme, 'codex-gray');
      assert.equal(await color('#panel'), 'rgb(45, 45, 45)');
      assert.equal(await color('#chat-sidebar'), 'rgb(51, 51, 51)');
      assert.equal(await color('.user-message-body'), 'rgb(135, 62, 96)');
      await shot('codex-gray');
      await choose('codex-light');
      assert.equal(saved().appearanceTheme, 'codex-light');
      assert.equal(await color('#panel'), 'rgb(255, 255, 255)');
      assert.equal(await color('.user-message-body'), 'rgb(253, 237, 244)');
      assert.equal(await js('getComputedStyle(document.querySelector(".ai-text")).color'), 'rgb(26, 28, 31)');
      await shot('codex-light');
      await click('#tb-settings-btn');
      await until(() => js('!document.querySelector("#settings-scrim").classList.contains("hidden")'), 'settings open');
      assert.equal(await color('#settings'), 'rgb(255, 255, 255)');
      assert.equal(await js('getComputedStyle(document.querySelector("#settings input")).color'), 'rgb(26, 28, 31)');
      await shot('codex-light-settings');
      await click('#settings .s-close');
      await choose('original');
      assert.equal(await color('#panel'), 'rgb(63, 54, 66)');
      assert.equal(await color('.user-message-body'), 'rgb(60, 131, 245)');
      await choose('codex-very-light-gray');
      assert.equal(saved().appearanceTheme, 'codex-very-light-gray');
      assert.equal(await color('#panel'), 'rgb(54, 54, 54)');
      assert.equal(await color('#chat-sidebar'), 'rgb(40, 40, 40)');
      assert.equal(await color('.user-message-body'), 'rgb(40, 40, 40)');
      assert.equal(await color('#composer'), 'rgb(64, 64, 64)');
      assert.equal(await js('getComputedStyle(document.querySelector(".ai-text")).color'), 'rgb(255, 255, 255)');
      await shot('very-light-gray');
      await click('#theme-btn');
      await shot('very-light-gray-menu');
      await click('#theme-btn');
      await choose('codex-very-light-gray-pink');
      assert.equal(saved().appearanceTheme, 'codex-very-light-gray-pink');
      assert.equal(await color('#panel'), 'rgb(54, 54, 54)');
      assert.equal(await color('#chat-sidebar'), 'rgb(40, 40, 40)');
      assert.equal(await color('#composer'), 'rgb(64, 64, 64)');
      assert.equal(await color('.user-message-body'), 'rgb(135, 62, 96)');
      assert.equal(await js('getComputedStyle(document.querySelector(".user-message-body")).color'), 'rgb(254, 248, 251)');
      await shot('very-light-gray-pink');
      await click('#theme-btn');
      assert.ok(await js('document.querySelector("#theme-menu").getBoundingClientRect().width < 250'), 'appearance menu stays compact in a wide window');
      await shot('very-light-gray-pink-menu');
      await js('document.querySelector("#theme-menu").dispatchEvent(new KeyboardEvent("keydown", {key:"Home", bubbles:true}))');
      assert.equal(await js('document.activeElement.dataset.themeChoice'), 'original');
      await js('document.querySelector("#theme-menu").dispatchEvent(new KeyboardEvent("keydown", {key:"End", bubbles:true}))');
      assert.equal(await js('document.activeElement.dataset.themeChoice'), 'codex-very-light-gray-pink');
      await js('document.querySelector("#theme-menu").dispatchEvent(new KeyboardEvent("keydown", {key:"Escape", bubbles:true}))');
      assert.equal(await js('document.activeElement.id'), 'theme-btn');
      rejectSave = true; await choose('codex-dark'); rejectSave = false;
      assert.equal(await js('document.documentElement.dataset.cueTheme'), 'codex-very-light-gray-pink', 'failed save restores the working theme');
      assert.equal(saved().appearanceTheme, 'codex-very-light-gray-pink');
      const loaded = new Promise(resolve => wc.once('did-finish-load', resolve)); wc.reload(); await loaded;
      await until(() => js('document.documentElement.dataset.cueTheme === "codex-very-light-gray-pink" && document.querySelectorAll(".response-group").length === 24'), 'saved appearance and thread survive reload');
      await until(() => js('!document.querySelector("#conversation-rail").hidden'), 'rail restored');
      assert.equal(await js('document.querySelectorAll(".conversation-mark").length'), 24);
      assert.equal(await js('document.querySelectorAll(".conversation-mark[aria-current=location]").length'), 1);
      const point = await js('(()=>{const r=document.querySelectorAll(".conversation-mark")[10].getBoundingClientRect();return {x:Math.round(r.left+3),y:Math.round(r.top+r.height/2)}})()');
      wc.sendInputEvent({ type: 'mouseMove', ...point }); await pause(180);
      assert.ok(await js('document.querySelectorAll(".conversation-mark")[10].firstChild.getBoundingClientRect().width') > 20, 'hover expands the targeted dash');
      assert.ok(await js('document.querySelectorAll(".conversation-mark")[9].firstChild.getBoundingClientRect().width') > 12, 'neighboring dashes taper');
      assert.equal(await js('document.querySelectorAll("#conversation-rail [title], #conversation-rail [role=tooltip]").length'), 0, 'no hover popup');
      await shot('rail-hover');
      const bounds = win.getBounds(); await click('.conversation-mark');
      await until(() => js('document.querySelector("#messages").scrollTop < 10'), 'click jumps to the first exchange');
      assert.deepEqual(win.getBounds(), bounds, 'rail interaction never drags the overlay');
      await js('document.querySelector(".conversation-mark").focus();document.querySelector("#conversation-rail").dispatchEvent(new KeyboardEvent("keydown", {key:"End", bubbles:true}))');
      await until(() => js('document.querySelector(".conversation-mark:last-child").getAttribute("aria-current") === "location"'), 'keyboard navigation reaches the last exchange');
      await click('#new-answer-thread');
      await until(() => js('document.querySelector("#conversation-rail").hidden'), 'new chat clears the rail');
      await js('(()=>{const c=document.querySelector("#messages");for(let i=0;i<200;i++){const g=document.createElement("div");g.className="response-group";g.style.height="70px";g.textContent="Synthetic position "+i;c.append(g)}})()');
      await until(() => js('document.querySelectorAll(".conversation-mark").length === 80'), 'long histories use bounded rail markers');
      assert.equal(requests, 0, 'appearance and navigation cost no API tokens');
      assert.deepEqual(external, [], 'appearance makes no external requests');
      const persisted = saved(); assert.equal(persisted.apiKeys.openai, 'synthetic-only'); assert.equal(persisted.provider, 'openai');
      clearTimeout(timer);
      console.log('PASS: all six themes, settings persistence and reload, save-error rollback, keyboard theme menu, readable light settings, animated rail hit testing, no hover popups, click/keyboard jumps, new-chat reset, bounded 200-message history, no capture or provider requests.');
      app.exit(0);
    } catch (error) { fail(error); }
  });
});
require('../main');
