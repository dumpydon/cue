// Exercise a real, unmodified Windows executable on a disposable Actions runner.
// A temporary profile and loopback-only DevTools session are used for this test only.
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { fileURLToPath } = require('node:url');
const WebSocket = require('ws');

async function waitFor(read, label, timeout = 20000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    const value = await read();
    if (value) return value;
    await delay(150);
  }
  throw Error('Timed out waiting for ' + label);
}

async function exercise(exe, profile, first) {
  const server = net.createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  const child = spawn(exe, ['--user-data-dir=' + profile, '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=' + port], { stdio: 'ignore' });
  let socket;
  try {
    const target = await waitFor(async () => {
      if (child.exitCode !== null) throw Error('Exited at startup: ' + child.exitCode);
      const pages = await fetch('http://127.0.0.1:' + port + '/json/list', {signal: AbortSignal.timeout(2000)})
        .then(r => r.json()).catch(() => []);
      return pages.find(p => p.type === 'page' && p.url.endsWith('/renderer/index.html'));
    }, 'packaged window', 40000);
    const entry = path.join(path.dirname(exe), 'resources/app/renderer/index.html');
    assert.equal(fileURLToPath(target.url).toLowerCase(), entry.toLowerCase());
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await once(socket, 'open');
    let seq = 0;
    async function evaluate(expression) {
      const id = ++seq;
      socket.send(JSON.stringify({id, method:'Runtime.evaluate', params:{expression, awaitPromise:true, returnByValue:true}}));
      const signal = AbortSignal.timeout(10000);
      for (;;) {
        const reply = JSON.parse((await once(socket, 'message', {signal}))[0]);
        if (reply.id !== id) continue;
        if (reply.error || reply.result.exceptionDetails) throw Error('Packaged UI evaluation failed: ' + expression);
        return reply.result.result.value;
      }
    }
    await waitFor(() => evaluate('window.cue?.platform === "win32" && !!window.CueListening && !!document.querySelector("#messages .chat-empty")'), 'Windows UI');
    assert.equal(await evaluate('window.cue.captureState().then(s=>s.active)'), false);
    assert.equal(await evaluate('window.cue.settingsGet().then(s=>s.meetingAudio)'), false);
    assert.equal(await evaluate('document.querySelector("#workspace-btn").hidden && document.querySelector("#presence-btn").hidden'), true);
    assert.equal(await evaluate('document.querySelector("#assist-shortcut-hint").textContent'), 'Alt+Shift+↵');
    if (first) {
      await waitFor(() => evaluate('!document.querySelector("#onboard-scrim").classList.contains("hidden")'), 'first launch');
      await evaluate('document.querySelector("#ob-next").click()');
      assert.match(await evaluate('document.querySelector("#ob-body").innerText'), /Windows Settings/);
      await evaluate('document.querySelector("#ob-skip").click()');
      await waitFor(() => evaluate('cue.settingsGet().then(s=>s.onboarded)'), 'saved onboarding');
      await evaluate('document.querySelector("#tb-settings-btn").click()');
      await waitFor(() => evaluate('!document.querySelector("#settings-scrim").classList.contains("hidden")'), 'Settings');
      assert.equal(await evaluate('document.querySelectorAll(".s-tab").length'), 5);
      await evaluate('document.querySelector(".s-tab[data-tab=attachments]").click()');
      assert.equal(await evaluate('document.querySelector("#attachment-quality").value'), 'balanced');
      await evaluate('document.querySelector("#s-close").click()');
      await waitFor(() => evaluate('document.querySelector("#settings-scrim").classList.contains("hidden")'), 'close Settings');
      await evaluate('cue.settingsSet({attachmentQuality:"economy"}).then(()=>true)');
    } else {
      assert.equal(await evaluate('cue.settingsGet().then(s=>s.onboarded && s.attachmentQuality==="economy")'), true);
    }
    await evaluate('setTimeout(()=>document.querySelector("#quit-btn").click(),200); true');
    const [status] = await once(child, 'exit', {signal: AbortSignal.timeout(20000)});
    assert.equal(status, 0, 'Quit should end the installed application');
  } finally {
    socket?.close();
    if (child.exitCode === null) child.kill();
  }
}

async function check() {
  assert.equal(process.platform, 'win32');
  assert.equal(process.env.GITHUB_ACTIONS, 'true');
  const exe = path.resolve(process.argv[2]);
  const resources = path.join(path.dirname(exe), 'resources');
  const entry = path.join(resources, 'app');
  const pkg = JSON.parse(fs.readFileSync(path.join(entry, 'package.json')));
  assert.equal(pkg.version, require('../package.json').version);
  for (const file of ['main.js','preload.js','renderer/renderer.js','renderer/index.html','renderer/chat-attachments.js',
    'renderer/vendor/pdf/pdf.worker.min.mjs','renderer/vendor/pdf/pdf.min.mjs','renderer/vendor/answers/answer-format.js','src/screen.js']) {
    assert.deepEqual(fs.readFileSync(path.join(entry,file)), fs.readFileSync(file), file);
  }
  const runtime = path.join(resources,'whisper-runtime');
  const result = spawnSync(path.join(runtime,'whisper-server.exe'), ['--help'], {cwd:runtime,encoding:'utf8',timeout:20000});
  assert.equal(result.status,0,'Packaged Whisper runtime must launch');
  assert.match(result.stdout+result.stderr,/--model/);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-package-'));
  try {
    await exercise(exe,profile,true);
    await exercise(exe,profile,false);
    console.log('PASS: Windows package resources, Whisper, onboarding, five settings tabs, saved preferences, relaunch and Quit.');
  } finally { fs.rmSync(profile, {recursive:true,force:true,maxRetries:5}); }
}

check().catch(error => { console.error(error); process.exitCode=1; });
