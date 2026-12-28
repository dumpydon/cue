const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');

// screen.js requires electron at load time; stub it the way llm.test.js stubs
// the openai SDK so the encoder can be exercised without a display.
const originalModuleLoad = Module._load;
Module._load = function loadWithElectronStub(request, parent, isMain) {
  if (request === 'electron') return { desktopCapturer: {}, screen: {} };
  return originalModuleLoad.call(this, request, parent, isMain);
};
const { createScreenCapture, encodeScreenshot, MAX_LONG_EDGE_PX, MAX_DATA_URL_BYTES } = require('../src/screen');
Module._load = originalModuleLoad;

// A stand-in for NativeImage. Higher resolution and quality produce more bytes.
function fakeImage(width, height, { log = [], density = quality => (quality - 10) / 200 } = {}) {
  return {
    getSize: () => ({ width, height }),
    isEmpty: () => false,
    resize(opts) {
      log.push({ resize: opts });
      const aspect = width / height;
      const w = opts.width != null ? opts.width : Math.round(opts.height * aspect);
      const h = opts.height != null ? opts.height : Math.round(opts.width / aspect);
      return fakeImage(w, h, { log, density });
    },
    toJPEG(quality) {
      const bytes = Math.round(width * height * density(quality));
      log.push({ toJPEG: quality, width, height, bytes });
      return Buffer.alloc(bytes, 1);
    }
  };
}

function jpegBytes(url) { return Buffer.from(url.split(',')[1], 'base64').length; }

test('a 4K capture gains resolution while staying inside 2× the old encoding of that frame', () => {
  const log = [];
  const url = encodeScreenshot(fakeImage(3840, 2160, { log }));

  assert.match(url, /^data:image\/jpeg;base64,/);
  assert.deepEqual(log[0], { resize: { width: 1568 } });
  const legacy = log[1];
  assert.equal(legacy.toJPEG, 70);
  assert.deepEqual(log[2], { resize: { width: 2048 } });
  assert.ok(log.some(entry => entry.width === 2048 && entry.toJPEG > 70 && entry.bytes === jpegBytes(url)));
  assert.ok(jpegBytes(url) > legacy.bytes && jpegBytes(url) <= legacy.bytes * 2);
  assert.ok(Buffer.byteLength(url) <= MAX_DATA_URL_BYTES);
});

test('an oversized high-resolution candidate steps down within the per-frame byte cap', () => {
  const log = [];
  const url = encodeScreenshot(fakeImage(3840, 2160, { log, density: quality => quality <= 70 ? .25 : .4 }));
  const legacy = log[1];
  const chosen = log.find(entry => entry.bytes === jpegBytes(url));
  assert.ok(chosen.width > 1568 && chosen.width < 2048, 'an intermediate width preserves more source detail');
  assert.ok(jpegBytes(url) <= legacy.bytes * 2);
});

test('a portrait capture is resized by its height', () => {
  const log = [];
  encodeScreenshot(fakeImage(1200, 2600, { log }));
  assert.deepEqual(log[0], { resize: { height: 1568 } });
  assert.deepEqual(log[2], { resize: { height: MAX_LONG_EDGE_PX } });
});

test('a small capture is never upscaled', () => {
  const log = [];
  const url = encodeScreenshot(fakeImage(1280, 800, { log }));
  assert.ok(log.every(entry => entry.width === 1280 && entry.height === 800));
  assert.ok(jpegBytes(url) > log[0].bytes && jpegBytes(url) <= log[0].bytes * 2);
});

test('capture chooses the display under the pointer and allocates bounded thumbnails',async()=>{
 let options;
 const capture=createScreenCapture({platform:'linux',displays:{getPrimaryDisplay:()=>({id:1,size:{width:1920,height:1080}}),getCursorScreenPoint:()=>({x:3000,y:100}),getDisplayNearestPoint:()=>({id:2,size:{width:5120,height:2880}})},capturer:{getSources:async value=>{options=value;return [{display_id:'1',thumbnail:fakeImage(100,100)},{display_id:'2',thumbnail:fakeImage(2048,1152)}];}}});
 const result=await capture();assert.deepEqual(options.thumbnailSize,{width:2048,height:1152});assert.ok(result.length>100000);
});

test('HiDPI fallback captures actual pixels and budgets against the former logical-size JPEG', async () => {
  const log = [];
  const capture = createScreenCapture({
    platform: 'darwin', nativeCapture: async () => null,
    displays: { getPrimaryDisplay: () => ({ id: 1, scaleFactor: 2, size: { width: 1440, height: 900 } }) },
    capturer: { async getSources({ thumbnailSize }) {
      assert.deepEqual(thumbnailSize, { width: 2048, height: 1280 });
      return [{ display_id: '1', thumbnail: fakeImage(thumbnailSize.width, thumbnailSize.height, { log }) }];
    } },
  });
  const url = await capture();
  assert.deepEqual(log[0], { resize: { width: 1440 } });
  assert.equal(log[1].toJPEG, 70);
  assert.ok(jpegBytes(url) <= 2 * log[1].bytes);
});
test('a hung capture times out and cannot accumulate overlapping native capture jobs',async()=>{
 let release,calls=0;
 const capture=createScreenCapture({platform:'linux',timeoutMs:15,displays:{getPrimaryDisplay:()=>({id:1,size:{width:100,height:100}})},capturer:{getSources:()=>{calls++;return new Promise(resolve=>{release=resolve;});}}});
 await assert.rejects(capture(),{code:'SCREEN_CAPTURE_TIMEOUT'});
 await assert.rejects(capture(),{code:'SCREEN_CAPTURE_BUSY'});assert.equal(calls,1);
 release([{display_id:'1',thumbnail:fakeImage(10,10)}]);await new Promise(resolve=>setImmediate(resolve));
 const controller=new AbortController();const pending=capture({signal:controller.signal});controller.abort(new Error('stopped'));await assert.rejects(pending,/stopped/);
 release([]);
});
test('dense images keep the existing absolute request ceiling',()=>{
 assert.throws(()=>encodeScreenshot({getSize:()=>({width:0,height:0})}),/empty/);
 const log = [];
 const url=encodeScreenshot(fakeImage(3840,3840,{log,density:quality=>quality/50}));
 const legacy=log.find(entry=>entry.bytes>0 && 23 + Math.ceil(entry.bytes/3)*4<=MAX_DATA_URL_BYTES);
 assert.ok(Buffer.byteLength(url)<=MAX_DATA_URL_BYTES);
 assert.ok(jpegBytes(url)<=legacy.bytes*2);
});

test('economy, balanced and detail use distinct edge and byte budgets', () => {
  const samples = ['economy', 'balanced', 'detail'].map(quality => {
    const log = [];
    const bytes = jpegBytes(encodeScreenshot(fakeImage(4000, 2500, { log }), { quality }));
    return { bytes, edge: Math.max(...log.map(e => e.width || 0)) };
  });
  assert.deepEqual(samples.map(s => s.edge), [1280, 2048, 3072]);
  assert.ok(samples[0].bytes < samples[1].bytes && samples[1].bytes < samples[2].bytes);
});
