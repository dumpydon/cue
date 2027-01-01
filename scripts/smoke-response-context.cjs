// Isolated request/renderer regression. Never reads the user's profile, captures
// a physical source, or calls a real model. Run with Electron.
const { app, clipboard, systemPreferences, desktopCapturer, globalShortcut, nativeImage, screen } = require('electron');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { encodeScreenshot, MAX_DATA_URL_BYTES } = require('../src/screen');
const { DEFAULTS } = require('../src/shortcuts');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-response-context-'));
app.setPath('userData', profile); process.env.LOCALAPPDATA = profile;
const downloads = fs.mkdtempSync(path.join(profile, 'downloads-'));
app.setPath('downloads', downloads);
fs.writeFileSync(path.join(profile, 'cue-data.json'), JSON.stringify({
  onboarded: true, provider: 'openai', screenShareProtection: false, appearanceTheme: 'codex-very-light-gray-pink',
  apiKeys: { openai: 'synthetic-only' },
  salaryTarget: '$100k', whyCompany: 'Their accessibility work.',
}), { mode: 0o600 });
const turns = [
  { channel: 'them', text: 'Tell me about a time you improved reliability.', ts: Date.now() - 5000 },
  { channel: 'you', text: 'The Redis queue used a 30-second retry delay. I did not build the queue.', ts: Date.now() - 4000 },
  { channel: 'them', text: 'Why that delay?', ts: Date.now() - 3000 },
  { channel: 'them', text: 'What are your salary expectations?', ts: Date.now() - 2000 },
  { channel: 'you', text: 'Could we discuss adapting a pretrained model?', ts: Date.now() - 1500 },
  { channel: 'them', text: 'What is LLM fine-tuning?', ts: Date.now() - 1000 },
];
fs.writeFileSync(path.join(profile, 'meetings.json'), JSON.stringify([{
  id: 'response-fixture', title: 'Synthetic interview', startedAt: Date.now() - 6000,
  endedAt: null, transcript: turns, summary: '', actionItems: [], followUp: [],
}]));
systemPreferences.getMediaAccessStatus = () => 'granted';
systemPreferences.askForMediaAccess = () => { throw Error('Physical capture permission is forbidden'); };
desktopCapturer.getSources = () => { throw Error('Physical screen capture is forbidden'); };
const shortcuts = new Map();
globalShortcut.register = (key, callback) => { shortcuts.set(key, callback); return true; };
globalShortcut.unregister = key => { shortcuts.delete(key); };
globalShortcut.unregisterAll = () => { shortcuts.clear(); };
let captureWorks = true, imageDataUrl, captures = 0;
let copiedImage, clipboardFails = false;
clipboard.writeImage = image => {
  if (clipboardFails) throw Error('Synthetic clipboard failure');
  copiedImage = image;
};
require('../src/screen').captureScreenshot = async () => {
  captures++;
  if (!captureWorks) throw Error('Synthetic unavailable screenshot');
  return imageDataUrl;
};
require('../src/model-catalog').createModelCatalog = () => ({ get: async () => ({ models: [], live: false }) });
const requests = [];
let nextResult = 'I used a retry delay to let the upstream service recover.', failure = false, hold = false, release;
require('../src/llm').createLLM = () => ({ ready: true, provider: 'openai', model: 'synthetic', async stream(request) {
  if (request.system.startsWith('You are cue, writing private meeting notes')) return 'Synthetic meeting summary.';
  requests.push(request);
  const result = nextResult;
  if (hold) {
    request.onToken?.('Old partial answer');
    await new Promise(resolve => { release = resolve; });
    request.onToken?.('LATE_OLD_TOKEN');
    return 'Old finished answer';
  }
  if (failure) { request.onToken?.('FAILED_PARTIAL'); throw Object.assign(Error('Synthetic provider failure'), { notice: 'invalidKey' }); }
  if (result) request.onToken?.(result);
  return result;
} });
const appLink = require('../vendor/app-link'), BaseServer = appLink.AppLinkServer;
appLink.AppLinkServer = class extends BaseServer { constructor(options) { super({ ...options, appId: options.appId + '.response-test-' + process.pid }); } };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, label) { for (let i = 0; i < 250; i++) { if (await check()) return; await pause(20); } throw Error('Timed out: ' + label); }
const deadline = setTimeout(() => fail(Error('Response context smoke timed out')), 90000);
function fail(error) { clearTimeout(deadline); console.error(error); app.exit(1); }
process.on('unhandledRejection', fail); process.on('uncaughtException', fail);
const prepareRenderWindow = require('./smoke-render-window.cjs');
app.on('browser-window-created', (_, win) => {
  prepareRenderWindow(win);
  win.webContents.once('did-finish-load', async () => {
    if (!win.webContents.getURL().endsWith('/renderer/index.html')) return;
    const wc = win.webContents, js = code => wc.executeJavaScript(code, true);
    const last = '.response-group:last-child';
    const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const zoomKey = key => wc.emit('before-input-event', { preventDefault() {} },
      { type: 'keyDown', [process.platform === 'darwin' ? 'meta' : 'control']: true, key });
    const command = process.platform === 'darwin' ? { metaKey: true } : { ctrlKey: true };
    const draft = text => js(`(() => {
      const input = document.querySelector('#input');
      input.focus(); input.value = ${JSON.stringify(text)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    const draftText = () => js('document.querySelector("#input").value');
    const enter = (modifiers = {}) => js(`document.querySelector('#input').dispatchEvent(new KeyboardEvent('keydown', ${JSON.stringify({
      key: 'Enter', bubbles: true, cancelable: true, ...modifiers,
    })}))`);
    const groupText = () => js(`document.querySelector(${JSON.stringify(last)}).textContent`);
    const scrollToLast = () => js(`(() => {
      const feed = document.querySelector('#messages');
      feed.scrollTop += document.querySelector('${last}').getBoundingClientRect().top - feed.getBoundingClientRect().top;
    })()`);
    async function shot(name) {
      const dir = process.env.CUE_ANSWER_INPUT_QA_DIR;
      if (!dir) return;
      fs.mkdirSync(dir, { recursive: true }); await pause(80);
      const { width, height } = win.getBounds();
      fs.writeFileSync(path.join(dir, name + '.png'), (await wc.capturePage({ x: 300, y: 0, width: width - 600, height })).toPNG());
    }
    async function submit(action, label, { callsProvider = true } = {}) {
      const before = requests.length;
      await action();
      if (callsProvider) await until(() => requests.length === before + 1, 'provider receives ' + label);
      await until(() => js('!document.querySelector("#new-answer-thread").disabled'), 'answer settles');
      if (!callsProvider) { await pause(80); assert.equal(requests.length, before, 'missing evidence does not call a provider'); }
      return requests.at(-1);
    }
    function ask(mode, text, options) {
      return submit(() => js(`window.cue.ask(${JSON.stringify({ mode, text })})`), mode, options);
    }
    try {
      await until(() => js('!!window.CueMeetingModeUI && !!document.querySelector("#new-answer-thread")'), 'renderer initialized');
      await js('window.CueMeetingModeUI.ready');
      const area = screen.getPrimaryDisplay().workArea;
      const geometry = require('../src/window-geometry');
      win.setBounds(geometry.restoreBounds({ windowWidth: 980, windowHeight: 850 }, area));
      const frame = nativeImage.createFromDataURL(await js(`(() => {
        const canvas = document.createElement('canvas'); canvas.width = 3540; canvas.height = 2040;
        const ctx = canvas.getContext('2d'); ctx.scale(3, 3);
        ctx.fillStyle = '#14171c'; ctx.fillRect(0, 0, 1180, 680);
        ctx.fillStyle = '#242931'; ctx.fillRect(0, 0, 1180, 58);
        ctx.fillStyle = '#1d232c'; ctx.fillRect(586, 76, 576, 586);
        ctx.fillStyle = '#93b8ff'; ctx.font = '22px system-ui'; ctx.fillText('Coding practice · Example screen', 26, 37);
        ctx.fillStyle = '#f1f4f9'; ctx.font = 'bold 31px system-ui'; ctx.fillText('Count connected servers', 26, 122);
        ctx.font = '20px system-ui';
        ['Two servers can communicate if they share', 'a row or a column. Count each server once.', 'Example input', '[[1, 0], [1, 1]]', 'Expected output: 3'].forEach((line, i) => ctx.fillText(line, 26, 178 + 46 * i));
        ctx.fillStyle = '#b6d4ff'; ctx.font = '20px monospace';
        ['def count_servers(grid):', '    rows = count_rows(grid)', '    cols = count_columns(grid)', '    return count_connected(rows, cols)'].forEach((line, i) => ctx.fillText(line, 608, 122 + 40 * i));
        return canvas.toDataURL('image/png');
      })()`));
      const legacyJPEG = frame.resize({ width: 1568 }).toJPEG(70);
      const improved = encodeScreenshot(frame);
      const improvedBytes = Buffer.from(improved.split(',')[1], 'base64').length;
      const improvedImage = nativeImage.createFromDataURL(improved);
      const { width: imageWidth, height: imageHeight } = improvedImage.getSize();
      assert.ok(imageWidth > 1568 && imageWidth <= 2048, 'real Electron encoding retains more source pixels');
      assert.ok(improvedBytes > legacyJPEG.length && improvedBytes <= legacyJPEG.length * 2, 'real JPEG fits within twice the old encoding');
      assert.ok(Buffer.byteLength(improved) <= MAX_DATA_URL_BYTES);
      console.log(`Synthetic screen: ${legacyJPEG.length} → ${improvedBytes} JPEG bytes, 1568 → ${imageWidth} px wide.`);
      imageDataUrl = `data:image/jpeg;base64,${legacyJPEG.toString('base64')}`;
      let request = await ask('answerThis', 'Why that delay?');
      assert.match(request.turns[0].text, /Redis queue used a 30-second retry delay/);
      assert.doesNotMatch(request.turns[0].text, /salary expectations/);
      assert.match(await js('document.querySelector(".category-pill").textContent'), /Behavioral/);
      assert.equal(request.maxTokens, 768);
      await until(() => js(`!!document.querySelector('${last} .answer-input-conversation')`), 'transcript appears on the answered question');
      await click(`${last} summary`);
      await until(() => js(`document.querySelectorAll('${last} .answer-input-turn').length === 3`), 'exact preceding conversation opens');
      assert.doesNotMatch(await groupText(), /salary expectations|LLM fine-tuning/);
      await click(`${last} summary`);
      request = await ask('ask', 'Make that answer shorter.');
      assert.deepEqual(request.turns.map(turn => turn.role), ['user', 'assistant', 'user']);
      assert.match(request.turns[1].text, /upstream service recover/);
      assert.equal(request.maxTokens, 2200);
      assert.match(request.system, /suggested drafts, not evidence/);

      request = await ask('recap', '');
      assert.equal(request.turns.length, 1);
      assert.doesNotMatch(request.turns[0].text, /upstream service recover/);
      request = await ask('ask', 'Add one concrete example.');
      assert.equal(request.turns.length, 5, 'recap does not pollute the answer thread');
      await js('document.querySelector("#new-answer-thread").click()');
      await until(() => js('document.querySelector("#messages").children.length===0'), 'New thread clears answers');
      request = await ask('ask', 'Fresh question.');
      assert.equal(request.turns.length, 1);
      assert.doesNotMatch(request.turns[0].text, /Redis queue/, 'new saved chat excludes unrelated inactive recordings');

      await js('window.cue.meetingModesMutate("activate",{id:"interview"})');
      request = await ask('ask', 'Why do you want to work here?');
      assert.equal(request.turns.length, 1, 'switching active mode isolates earlier drafts');
      assert.match(request.system, /Their accessibility work/);
      assert.doesNotMatch(request.system, /Salary Target/);
      const beforeFailure = request.turns.length;
      failure = true;
      await ask('ask', 'Failure fixture.');
      const visibleNotice = () => js('document.querySelector("#service-notice").matches(":popover-open")');
      await until(visibleNotice, 'provider notice is visible');
      assert.equal(await js('document.querySelector("#service-notice-message").textContent'), 'API incorrect');
      await click('#service-notice button');
      await until(async () => !await visibleNotice(), 'dismissal closes notice');
      failure = false;
      nextResult = '';
      await ask('ask', 'Empty fixture.');
      assert.match(await js('document.querySelector("#messages .response-group:last-child").textContent'), /returned no answer/);
      nextResult = 'A complete synthetic answer.';
      request = await ask('ask', 'After the failed requests.');
      assert.equal(request.turns.length, beforeFailure + 2);
      assert.doesNotMatch(JSON.stringify(request.turns), /FAILED_PARTIAL|Failure fixture|Empty fixture/);
      await js('window.cue.settingsSet({smart:true})');
      request = await ask('leetcode', '');
      assert.equal(request.turns.length, 1);
      assert.equal(request.maxTokens, 6144);
      assert.equal(request.imageDataUrl, imageDataUrl);
      await until(() => js(`!!document.querySelector('${last} .answer-input-thumbnail')`), 'coding answer keeps its screenshot');
      assert.equal(await js(`!!document.querySelector('${last} .answer-input-conversation')`), false, 'screen-only prompt has no transcript card');
      const legacyId = await js('window.cue.chatsState().then(({chat}) => chat.exchanges.at(-1).id)');

      nextResult = 'Fine-tuning adapts a pretrained model using a focused dataset.';
      await draft('Keep this question for later.');
      const beforeSay = captures;
      request = await submit(() => enter({ shiftKey: true }), 'Shift+Enter');
      assert.equal(request.imageDataUrl, null);
      assert.equal(captures, beforeSay);
      assert.match(request.turns.at(-1).text, /What should I say next\?/);
      assert.doesNotMatch(request.turns.at(-1).text, /Keep this question for later/);
      assert.equal(await draftText(), 'Keep this question for later.');
      await draft('');
      await scrollToLast(); // Trigger the lazy transcript preview even on short displays.
      await until(() => js(`document.querySelector('${last} .answer-input-preview')?.textContent.includes('Them · What is LLM fine-tuning?')`), 'voice reply previews the other speaker’s question');
      await click(`${last} summary`);
      await until(() => js(`document.querySelector('${last} .answer-input-transcript')?.textContent.includes('Could we discuss adapting a pretrained model?')`), 'expanded voice context includes both speakers');
      await scrollToLast();
      await shot('voice-reply');

      captureWorks = true;
      imageDataUrl = improved;
      nextResult = 'Count servers per row and column. Then count each server whose row or column contains another server.';
      request = await ask('assist', '');
      assert.equal(request.imageDataUrl, imageDataUrl);
      await until(() => js(`!!document.querySelector('${last} .answer-input-thumbnail')`), 'screen attachment is saved');
      await scrollToLast();
      await until(() => js(`document.querySelector('${last} .answer-input-thumbnail img:not([hidden])')?.naturalWidth > 0`), 'screen preview loads in the live thread');
      const source = await js(`(async () => {
        const { chat } = await window.cue.chatsState(), turn = chat.exchanges.at(-1);
        return { chatId: chat.id, exchangeId: turn.id, createdAt: turn.createdAt, inputs: turn.inputs };
      })()`);
      assert.deepEqual(source.inputs, { screenshot: true, transcript: true });
      const args = JSON.stringify([source.chatId, source.exchangeId]);
      const readInput = kind => js(`window.cue.chatInput(...${args}, ${JSON.stringify(kind)})`);
      const savedImage = await readInput('screenshot');
      assert.equal(savedImage, request.imageDataUrl, 'opened image uses the same JPEG bytes as the provider');
      const thumbnail = nativeImage.createFromDataURL(await readInput('thumbnail'));
      assert.equal(thumbnail.getSize().width, 256);
      assert.ok(request.turns.at(-1).text.includes(require('../src/response-context').formatSelectedTranscript(await readInput('transcript'))));
      const liveTime = await js(`document.querySelector('${last} time').textContent`);
      assert.equal(liveTime, require('../renderer/answer-inputs').formatTimestamp(source.createdAt));

      const numRequests = requests.length, numCaptures = captures;
      const loaded = new Promise(resolve => wc.once('did-finish-load', resolve)); wc.reload(); await loaded;
      await until(() => js(`!!document.querySelector('${last} .answer-input-thumbnail')`), 'screenshot and transcript restore on renderer reload');
      assert.equal(await js(`document.querySelector('${last} time').textContent`), liveTime);
      await click('#chat-title');
      await until(() => js('!!document.querySelector(".history-exchange:last-child .answer-input-thumbnail")'), 'history dialog renders saved sources');
      assert.equal(await js('document.querySelector(".history-exchange:last-child time").textContent'), liveTime);
      await click(`.history-exchange[data-exchange-id="${legacyId}"] .answer-input-thumbnail`);
      const readyImage = width => js(`document.querySelector('#answer-image-viewer[open] img:not([hidden])')?.naturalWidth === ${width}`);
      await until(() => readyImage(1568), 'previously saved lower-resolution JPEG still opens');
      await click('#answer-image-copy');
      await until(() => copiedImage?.getSize().width === 1568, 'legacy image still copies at its stored resolution');
      await click('#answer-image-close');
      await until(() => js('!document.querySelector("#answer-image-viewer").open'), 'X closes the legacy preview');
      await click('.history-exchange:last-child .answer-input-thumbnail');
      await until(() => readyImage(imageWidth), 'full screenshot opens from saved History');
      assert.equal(await js('document.querySelector("#answer-image-meta").textContent'), `${imageWidth} × ${imageHeight} px · ${(improvedBytes / 1000).toFixed(1)} KB`);
      assert.ok(await js('!!document.querySelector("#answer-image-close svg") && !!document.querySelector("#answer-image-copy svg")'));
      const displayed = () => js(`(() => {
        const r = document.querySelector('#answer-image-viewer img').getBoundingClientRect();
        return { width: r.width * devicePixelRatio, height: r.height * devicePixelRatio };
      })()`);
      const fit = await displayed();
      assert.ok(fit.width <= imageWidth + 1 && fit.height <= imageHeight + 1, 'fit does not upscale the saved pixels');
      assert.ok(Math.abs(fit.width / fit.height - imageWidth / imageHeight) < .01, 'fit preserves the image aspect ratio');
      await shot('screenshot-viewer');
      await click('#answer-image-zoom');
      const actual = await displayed();
      assert.ok(Math.abs(actual.width - imageWidth) <= 1 && Math.abs(actual.height - imageHeight) <= 1, 'actual size uses one device pixel per image pixel');
      zoomKey('+');
      await until(async () => Math.abs((await displayed()).width - imageWidth) <= 1, 'actual size survives app zoom');
      zoomKey('0');
      clipboardFails = true;
      await click('#answer-image-copy');
      await until(() => js('document.querySelector("#answer-image-copy").getAttribute("aria-label") === "Copy failed. Try again"'), 'clipboard failure gives a retry');
      clipboardFails = false;
      await click('#answer-image-copy');
      await until(() => js('document.querySelector("#answer-image-copy").getAttribute("aria-label") === "Image copied"'), 'copy reports success');
      assert.deepEqual(copiedImage.getSize(), { width: imageWidth, height: imageHeight });
      const pixelHash = image => createHash('sha256').update(image.toBitmap()).digest('hex');
      assert.equal(pixelHash(copiedImage), pixelHash(improvedImage), 'actual-size copy uses the original stored pixels');
      await click('#answer-image-zoom');
      assert.equal(await js('document.querySelector("#answer-image-zoom").getAttribute("aria-pressed")'), 'false');
      copiedImage = null;
      await click('#answer-image-copy');
      await until(() => copiedImage, 'copy works in fit mode');
      assert.equal(pixelHash(copiedImage), pixelHash(improvedImage), 'fit-mode copy uses the original stored pixels');
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
      await until(() => js('!document.querySelector("#answer-image-viewer").open && document.activeElement.classList.contains("answer-input-thumbnail")'), 'Escape dismisses the screenshot and returns focus');
      assert.equal(await js('document.querySelector("#sessions-scrim").classList.contains("hidden")'), false, 'Escape leaves History open');

      win.setBounds(geometry.restoreBounds({ windowWidth: 520, windowHeight: 360 }, area));
      for (let i = 0; i < 5; i++) zoomKey('+');
      await until(() => js('document.querySelector("#theme-zoom-level").textContent === "200%"'), 'compact overlay at 200% zoom');
      await click('.history-exchange:last-child .answer-input-thumbnail');
      await until(() => readyImage(imageWidth), 'full screenshot also opens in a compact window');
      assert.equal(await js(`(() => {
        const dialog = document.querySelector('#answer-image-viewer').getBoundingClientRect();
        const app = document.querySelector('#app').getBoundingClientRect();
        const buttons = [...document.querySelectorAll('.answer-image-actions button')];
        return dialog.left >= app.left && dialog.right <= app.right && dialog.top >= 0 && dialog.bottom <= innerHeight
          && buttons.every(button => {
            const r = button.getBoundingClientRect();
            return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') === button;
          });
      })()`), true, 'viewer fits inside the visible compact overlay');
      await click('#answer-image-viewer button[type=submit]');

      const attachmentDir = path.join(profile, 'chats', 'answer-inputs', source.chatId, source.exchangeId);
      fs.unlinkSync(path.join(attachmentDir, 'screen.jpg'));
      await click('.history-exchange:last-child .answer-input-thumbnail');
      await until(() => js('document.querySelector("#answer-image-viewer [role=status]").textContent.includes("unavailable")'), 'missing file shows a safe fallback');
      assert.equal(await js('document.querySelector("#answer-image-copy").disabled'), true, 'missing image cannot be copied');
      await click('#answer-image-viewer button[type=submit]');
      await click('#sessions-close');
      assert.equal(requests.length, numRequests, 'history inspection never makes a model request');
      assert.equal(captures, numCaptures, 'history inspection never captures the screen again');

      const staging = path.join(profile, 'chats', 'answer-inputs', '.staging');
      fs.rmdirSync(staging); fs.writeFileSync(staging, 'Synthetic unavailable storage');
      await ask('assist', '');
      await until(() => js('document.querySelector("#cue-status")?.textContent.includes("Could not save this answer")'), 'archive write failure is surfaced');
      assert.match(await groupText(), /Count servers per row and column/, 'write failure leaves the generated answer intact');
      assert.equal(await js(`!!document.querySelector('${last} .answer-inputs')`), false);
      fs.unlinkSync(staging); captureWorks = false;
      await ask('leetcode', '', { callsProvider: false });
      assert.equal(await js(`!!document.querySelector('${last} .answer-inputs')`), false, 'capture failure does not make a placeholder attachment');

      hold = true;
      const beforeHold = requests.length;
      await js('window.cue.ask({mode:"ask",text:"Pending old thread"})');
      await until(() => requests.length > beforeHold && !!release, 'pending stream');
      assert.equal(await js('document.querySelector("#new-answer-thread").disabled'), true);
      assert.equal((await js('window.cue.resetAnswerThread()')).ok, false);
      await js('window.cue.clearTranscript()');
      release(); hold = false;
      await until(() => js('!document.querySelector("#new-answer-thread").disabled'), 'stale stream settles');
      assert.doesNotMatch(await js('document.querySelector("#messages").textContent'), /LATE_OLD_TOKEN|Old partial/);
      await ask('say', '', { callsProvider: false });
      await ask('assist', '', { callsProvider: false });
      request = await ask('ask', 'New topic after clearing.');
      assert.equal(request.turns.length, 1);
      assert.doesNotMatch(JSON.stringify(request.turns), /Redis queue|Old finished|Pending old/);
      assert.equal(await js('document.querySelectorAll("#new-answer-thread").length'), 1);

      win.setBounds(geometry.restoreBounds({ windowWidth: 980, windowHeight: 850 }, area));
      zoomKey('0');
      captureWorks = true;
      request = await ask('assist', '');
      assert.equal(request.imageDataUrl, imageDataUrl);
      await until(() => js(`!!document.querySelector('${last} .answer-input-thumbnail')`), 'Smart assist saves a screen without an active call');
      await scrollToLast();
      await until(() => js(`!!document.querySelector('${last} .answer-input-thumbnail img:not([hidden])')`), 'screen-only thumbnail appears');
      assert.equal(await js(`!!document.querySelector('${last} .answer-input-conversation')`), false);
      await shot('smart-assist');
      const beforeFollowUp = captures;
      await draft('How much extra space does that take?');
      request = await submit(enter, 'Enter follow-up');
      assert.equal(request.imageDataUrl, null, 'Enter sends no image to the provider');
      assert.equal(captures, beforeFollowUp, 'Enter never captures even with permission granted');
      assert.match(request.turns.find(turn => turn.role === 'assistant').text, /Count servers per row and column/);
      assert.match(request.turns.at(-1).text, /How much extra space does that take\?/);
      assert.equal(await js(`!!document.querySelector('${last} .answer-inputs')`), false);

      await submit(enter, 'empty Enter', { callsProvider: false });
      await submit(() => click('#send-btn'), 'empty Send button', { callsProvider: false });
      assert.equal(captures, beforeFollowUp, 'empty text never starts Smart assist');
      await draft('line one');
      await submit(() => enter(command), 'Command/Ctrl+Enter newline', { callsProvider: false });
      assert.equal(await draftText(), 'line one\n', 'Command/Ctrl+Enter inserts a newline');
      assert.equal(captures, beforeFollowUp, 'the newline shortcut never captures the screen');
      await enter({ altKey: true });
      assert.equal(await draftText(), 'line one\n\n', 'Option/Alt+Enter also inserts a newline');
      await submit(() => enter({ isComposing: true }), 'IME confirmation', { callsProvider: false });
      assert.equal(await draftText(), 'line one\n\n');

      await draft('Add inline comments to the code on screen.');
      request = await submit(() => enter({ altKey: true, shiftKey: true }), 'Option/Alt+Shift+Enter');
      assert.equal(captures, beforeFollowUp + 1);
      assert.equal(request.imageDataUrl, imageDataUrl);
      assert.match(request.turns.at(-1).text, /Add inline comments to the code on screen/);
      await until(() => js(`!!document.querySelector('${last} .answer-input-thumbnail')`), 'attached screenshot appears on its question');

      await draft('Explain the highlighted line.');
      request = await submit(() => click('.act[data-mode=assist]'), 'Smart assist button');
      assert.equal(captures, beforeFollowUp + 2);
      assert.equal(request.imageDataUrl, imageDataUrl);
      assert.match(request.turns.at(-1).text, /Explain the highlighted line/);

      await draft('Now make that explanation shorter.');
      request = await submit(() => click('#send-btn'), 'Send button');
      assert.equal(request.imageDataUrl, null);
      assert.equal(captures, beforeFollowUp + 2, 'screenshot choice applies to one send');

      win.isVisible = () => true;
      win.emit('show');
      await until(() => shortcuts.has(DEFAULTS.assist), 'native Smart assist shortcut is registered');
      win.isFocused = () => true;
      if (process.platform === 'darwin') assert.equal(await js('window.cue.setKeyboardFocus(true)'), true);
      await draft('Use the screen for this focused draft.');
      request = await submit(shortcuts.get(DEFAULTS.assist), 'native shortcut in Cue');
      assert.match(request.turns.at(-1).text, /Use the screen for this focused draft/);
      assert.equal(request.imageDataUrl, imageDataUrl);
      assert.equal(captures, beforeFollowUp + 3);
      if (process.platform === 'darwin') {
        // Electron may report local focus during a passive click on macOS.
        await js('window.cue.setKeyboardFocus(false)');
      } else win.isFocused = () => false;
      await draft('Draft saved while another app is focused.');
      request = await submit(shortcuts.get(DEFAULTS.assist), 'native shortcut from another app');
      assert.match(request.turns.at(-1).text, /Respond with exactly what I should say right now/);
      assert.equal(request.imageDataUrl, imageDataUrl);
      assert.equal(captures, beforeFollowUp + 4);
      assert.equal(await draftText(), 'Draft saved while another app is focused.');

      assert.equal(await js('document.querySelector(".act[data-mode=say]").getAttribute("aria-keyshortcuts")'), 'Shift+Enter');
      assert.equal(await js('document.querySelector(".act[data-mode=assist]").getAttribute("aria-keyshortcuts")'), 'Alt+Shift+Enter');

      // The picker prepares locally. Enter includes the selected attachment once.
      const png = nativeImage.createFromDataURL(imageDataUrl).toPNG();
      const imageFile = path.join(profile, 'image.png');
      const namedImageFile = path.join(profile, 'codeyoung.png');
      fs.writeFileSync(imageFile, png);
      fs.writeFileSync(namedImageFile, png);
      if (process.platform === 'darwin') {
        fs.writeFileSync(path.join(downloads, 'image.png'), png);
        await click('#attachment-add');
        for (const selector of ['#cue-files-list .cue-folder', '#cue-files-list button:not(.cue-folder)']) {
          await until(() => js('!!document.querySelector(' + JSON.stringify(selector) + ')'), 'chooser entry');
          const r = await js('document.querySelector(' + JSON.stringify(selector) + ').getBoundingClientRect().toJSON()');
          for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({
            type, x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), button: 'left', clickCount: 1
          });
        }
        await until(() => js('!!document.querySelector(".attachment-status.ready")'), 'passive image import');
        assert.equal(await js('document.querySelector(".attachment-name").textContent'), 'image.png');
        await click('.attachment-remove');
      }
      wc.debugger.attach('1.3');
      const { root } = await wc.debugger.sendCommand('DOM.getDocument');
      const { nodeId } = await wc.debugger.sendCommand('DOM.querySelector', { nodeId: root.nodeId, selector: '#attachment-file' });
      const pick = filename => wc.debugger.sendCommand('DOM.setFileInputFiles', { nodeId, files: [filename] });
      await pick(imageFile);
      await until(() => js('!!document.querySelector(".attachment-status.ready")'), 'local image preparation');
      assert.equal(await js('document.querySelector(".attachment-name").textContent'), 'image.png', 'a picked file keeps its name');
      assert.match(await js('document.querySelector(".attachment-status").textContent'), /^BAL · [\d,]+ KB → [\d,]+ KB$/);
      assert.equal(await js(`(() => {
        const status = document.querySelector('.attachment-status.ready');
        const sample = status.textContent;
        status.textContent = 'BAL · 15,000 KB → 14,157 KB';
        const fits = status.scrollWidth <= status.clientWidth &&
          status.scrollHeight <= Math.ceil(parseFloat(getComputedStyle(status).lineHeight));
        status.textContent = sample;
        return fits;
      })()`), true, 'the compression line fits even with large values');
      await click('#tb-settings-btn');
      await until(() => js('!document.querySelector("#settings-scrim").classList.contains("hidden")'), 'open quality settings');
      assert.equal(await js('!!document.querySelector(\'[data-pane="keys"] #attachment-quality\')'), false);
      const settingsBounds = () => js('document.querySelector("#settings").getBoundingClientRect().toJSON()');
      const initialSettingsBounds = await settingsBounds();
      for (const tab of ['transcription', 'style', 'appearance', 'attachments']) {
        await click(`.s-tab[data-tab="${tab}"]`);
        await until(() => js(`!!document.querySelector('[data-pane="${tab}"]:not(.hidden)')`), tab + ' opens');
        assert.deepEqual(await settingsBounds(), initialSettingsBounds, tab + ' uses the same settings frame');
        if (tab === 'transcription') {
          assert.equal(await js(`(() => {
            const pane = document.querySelector('[data-pane="transcription"]');
            const done = document.querySelector('#s-close');
            const top = done.getBoundingClientRect().top;
            pane.scrollTop = pane.scrollHeight;
            const lastField = document.querySelector('#slides-interval').getBoundingClientRect();
            return pane.scrollTop > 0 && lastField.bottom <= pane.getBoundingClientRect().bottom &&
              done.getBoundingClientRect().top === top;
          })()`), true, 'audio scrolls to its last controls with Done fixed');
        }
      }
      assert.equal(await js('document.querySelector("#attachment-quality").value'), 'balanced');
      await js('document.querySelector("#attachment-quality").value="economy"');
      await click('#s-close');
      await until(() => js('document.querySelector(".attachment-status").textContent.startsWith("ECO · ")'), 're-encode draft at new quality');
      assert.equal(await js('window.cue.settingsGet().then(s => s.attachmentQuality)'), 'economy');
      await draft('Keep my draft while inspecting images.');
      await js(`(() => {
        const image = Uint8Array.from(atob('${png.toString('base64')}'), byte => byte.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(new File([image], 'image.png', { type: 'image/png' }));
        document.querySelector('#input').dispatchEvent(new ClipboardEvent('paste', {
          clipboardData: transfer, bubbles: true, cancelable: true
        }));
      })()`);
      await until(() => js('document.querySelectorAll(".attachment-open:not(:disabled)").length === 2'), 'two prepared thumbnails');
      assert.deepEqual(await js('[...document.querySelectorAll(".attachment-name")].map(el => el.textContent)'), ['image.png', 'screenshot.png']);
      assert.match(await js('document.querySelector(".attachment-status").title'), /^Economy compression · /);
      await click('.attachment-open[aria-label="Preview screenshot.png"]');
      await until(() => js('document.querySelector("#answer-image-viewer").open && !document.querySelector("#answer-image-zoom").disabled'), 'prepared image opens');
      assert.equal(await js('document.querySelector("#answer-image-title").textContent'), 'screenshot.png');
      await click('#answer-image-zoom');
      await js('document.querySelector("#answer-image-viewer").click()');
      assert.equal(await draftText(), 'Keep my draft while inspecting images.');
      await click('.attachment-remove');
      assert.equal(await js('document.querySelectorAll(".attachment-card").length'), 1);
      await pick(namedImageFile);
      await until(() => js('document.querySelectorAll(".attachment-open:not(:disabled)").length === 2'), 'individual removal and reattachment');
      const beforeAttachment = captures;
      await draft('Read the attached screenshot.');
      request = await submit(enter, 'attached image');
      assert.equal(request.attachmentImages.length, 2);
      assert.match(await groupText(), /screenshot\.png/);
      assert.match(await groupText(), /codeyoung\.png/);
      await until(() => js(`document.querySelectorAll('${last} .answer-input-thumbnail').length === 2`), 'both sent images are available in history');
      assert.equal(request.imageDataUrl, null);
      assert.equal(captures, beforeAttachment);
      await until(() => js('document.querySelector("#attachment-preview").hidden'), 'one-shot attachment cleared');
      await draft('Follow up as text.');
      request = await submit(enter, 'follow up after attachment');
      assert.ok(!request.attachmentImages?.length && !request.imageDataUrl);
      // Print a fixed, illustrated page instead of the variable chat transcript.
      // Verify the model input retains both the text and the illustration.
      const pdf = path.join(profile, 'notes.pdf');
      const sheet = new (require('electron').BrowserWindow)({
        show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
      });
      try {
        const html = '<p>Quarterly orchard report</p><svg width="240" height="120"><path fill="green" d="M0 120L100 20L230 120Z"/></svg>';
        await sheet.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
        fs.writeFileSync(pdf, await sheet.webContents.printToPDF({ printBackground: true }));
      } finally { sheet.destroy(); }
      const waitForPDF = async () => {
        for (let attempt = 0; attempt < 300; attempt++) {
          const state = await js(`(() => {
            const status = document.querySelector('.attachment-status');
            return { ready: status?.classList.contains('ready'), text: status?.textContent };
          })()`);
          if (state.ready) return;
          if (state.text && !/^(Preparing|Reading page)/.test(state.text)) throw Error('PDF preparation: ' + state.text);
          await pause(50);
        }
        throw Error('Timed out preparing ' + fs.statSync(pdf).size + ' byte PDF');
      };
      const editPage = value => js(`document.querySelector(".attachment-pages input").value="${value}"; document.querySelector(".attachment-pages input").dispatchEvent(new Event("input"))`);
      await pick(pdf);
      await waitForPDF();
      assert.match(await js('document.querySelector(".attachment-document-info").textContent'), /^p\. 1/);
      await editPage(2);
      await until(() => js('document.querySelector(".attachment-status").textContent.includes("between 1 and 1")'), 'reject out of range PDF pages');
      await editPage(1);
      await waitForPDF();
      await draft('Describe the attached page.');
      request = await submit(enter, 'illustrated PDF');
      assert.match(request.turns.at(-1).text, /Quarterly orchard report/);
      assert.equal(request.attachmentImages.length, 1);
      assert.equal(captures, beforeAttachment);
      await until(() => js('document.querySelector("#attachment-preview").hidden'), 'clear sent PDF');
      const oversized = path.join(profile, 'large.pdf');
      fs.writeFileSync(oversized, ''); fs.truncateSync(oversized, 15000001);
      await pick(oversized);
      await until(() => js('document.querySelector("#cue-status")?.textContent.includes("15 MB")'), 'oversized file rejected');
      assert.equal(await js('document.querySelector("#attachment-preview").hidden'), true);
      wc.debugger.detach();

      await draft('Keep focus in this draft.');
      await js('window.dispatchEvent(new Event("offline"))');
      await until(visibleNotice, 'offline notice');
      assert.equal(await js('document.activeElement.id'), 'input');
      assert.equal(await js('document.querySelector("#service-notice-message").textContent'), 'No internet connection');
      await pause(6600);
      assert.ok(await visibleNotice(), 'notice remains visible for seven seconds');
      await until(async () => !await visibleNotice(), 'notice fades and stops intercepting input');
      assert.equal(await draftText(), 'Keep focus in this draft.');
      clearTimeout(deadline);
      console.log('PASS: text-only Enter and Send, opt-in screenshots via Option/Alt+Shift+Enter, draft-safe Shift+Enter, Command/Ctrl+Enter newline, IME handling, illustrated PDFs, capped screenshots, provider/archive/clipboard parity, History, bounded recall, and stale stream protection.');
      app.quit();
    } catch (error) { fail(error); }
  });
});
require('../main');
