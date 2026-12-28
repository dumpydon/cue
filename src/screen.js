// Bounded screen capture with one native capture fallback per display source.
const { desktopCapturer, screen, nativeImage } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { waitWithSignal } = require('./answer-run');
const LEGACY_LONG_EDGE_PX = 1568;
const LEGACY_JPEG_QUALITY = 70;
const MAX_LONG_EDGE_PX = 2048;
const DETAIL_JPEG_QUALITY = 78;
const MAX_DATA_URL_BYTES = 3 * 1024 * 1024;
const JPEG_PREFIX = 'data:image/jpeg;base64,';
const MAX_JPEG_BYTES = Math.floor((MAX_DATA_URL_BYTES - JPEG_PREFIX.length) / 4) * 3;
const CAPTURE_TIMEOUT_MS = 8000;

function captureError(message, code = 'SCREEN_CAPTURE_FAILED') { return Object.assign(new Error(message), { code }); }
function resizeToLongEdge(image, edge) {
  const { width, height } = image.getSize();
  if (Math.max(width, height) <= edge) return image;
  return image.resize(width >= height ? { width: edge } : { height: edge });
}

function legacyJPEG(image, edge) {
  let out = resizeToLongEdge(image, edge);
  for (let attempt = 0; attempt < 6; attempt++) {
    const quality = LEGACY_JPEG_QUALITY - attempt * 5;
    const jpeg = out.toJPEG(quality);
    if (!jpeg?.length) throw captureError('The screen capture could not be encoded.');
    if (jpeg.length <= MAX_JPEG_BYTES) return { image: out, jpeg, quality };
    const size = out.getSize();
    out = size.width >= size.height ? out.resize({ width: Math.max(320, Math.floor(size.width * .8)) })
      : out.resize({ height: Math.max(320, Math.floor(size.height * .8)) });
  }
  throw captureError('The screen image is too large. Try a smaller display or type the question.');
}

function bestJPEG(image, best, quality, budget) {
  const highest = image.toJPEG(100);
  if (highest?.length && highest.length <= budget) return highest;
  let low = quality + 1, high = 99;
  while (low <= high) {
    const next = Math.floor((low + high) / 2);
    const jpeg = image.toJPEG(next);
    if (jpeg?.length && jpeg.length <= budget) { best = jpeg; low = next + 1; }
    else high = next - 1;
  }
  return best;
}

const profiles = {
  economy: { edge: 1280, multiplier: 1, floor: 70 },
  balanced: { edge: MAX_LONG_EDGE_PX, multiplier: 2, floor: DETAIL_JPEG_QUALITY },
  detail: { edge: 3072, multiplier: 4, floor: 85 }
};
function profileFor(quality) {
  return Object.hasOwn(profiles, quality) ? profiles[quality] : profiles.balanced;
}

function encodeScreenshot(image, { legacyLongEdge = LEGACY_LONG_EDGE_PX, quality = 'balanced' } = {}) {
  const { width, height } = image.getSize();
  if (!(width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height))) throw captureError('The screen capture was empty.');
  // Compare encodings of this same capture, not an average from other screens.
  const profile = profileFor(quality);
  const legacy = legacyJPEG(image, Math.min(profile.edge, legacyLongEdge));
  const budget = Math.min(profile.multiplier * legacy.jpeg.length, MAX_JPEG_BYTES);
  const baseline = legacy.image.getSize();
  const baselineEdge = Math.max(baseline.width, baseline.height);
  let edge = Math.min(profile.edge, Math.max(width, height));
  for (let attempt = 0; attempt < 2 && edge > baselineEdge; attempt++) {
    const larger = resizeToLongEdge(image, edge);
    const sample = larger.toJPEG(profile.floor);
    if (!sample?.length) break;
    if (sample.length <= budget) {
      return JPEG_PREFIX + bestJPEG(larger, sample, profile.floor, budget).toString('base64');
    }
    // Keep a quality floor at higher resolutions. Shrink the candidate using
    // its actual byte density, then try once more from the source pixels.
    edge = Math.floor(edge * Math.sqrt(budget / sample.length) * .98);
  }
  return JPEG_PREFIX + bestJPEG(legacy.image, legacy.jpeg, legacy.quality, budget).toString('base64');
}

function captureMacNative({ signal } = {}) {
  return new Promise(resolve => {
    const tmpPath = path.join(os.tmpdir(), `cue_capture_${Date.now()}_${Math.random().toString(36).slice(2)}.png`);
    // -m captures only the main display, avoiding extra untracked PNGs on a
    // multi-monitor Mac. Other displays use explicit Electron display IDs.
    execFile('/usr/sbin/screencapture', ['-x', '-m', '-t', 'png', tmpPath], { timeout: 4000, signal }, error => {
      let image = null;
      try {
        if (!error && fs.existsSync(tmpPath)) {
          const candidate = nativeImage?.createFromPath?.(tmpPath);
          if (candidate && !candidate.isEmpty()) image = candidate;
        }
      } catch { /* A failed native capture can use the Electron fallback. */ }
      finally { fs.unlink(tmpPath, () => resolve(image)); }
    });
  });
}

function createScreenCapture({ platform = process.platform, displays = screen, capturer = desktopCapturer,
  nativeCapture = captureMacNative, timeoutMs = CAPTURE_TIMEOUT_MS } = {}) {
  let fallbackPending = null;
  return async function capture({ signal, quality } = {}) {
    const controller = new AbortController();
    const abort = () => controller.abort(signal.reason);
    if (signal?.aborted) throw signal.reason;
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => controller.abort(captureError('Screen capture timed out. Type the question or try again.', 'SCREEN_CAPTURE_TIMEOUT')), timeoutMs);
    try {
      const primary = displays.getPrimaryDisplay();
      const target = displays.getDisplayNearestPoint && displays.getCursorScreenPoint
        ? displays.getDisplayNearestPoint(displays.getCursorScreenPoint()) : primary;
      if (platform === 'darwin' && String(target.id) === String(primary.id)) {
        const image = await waitWithSignal(nativeCapture({ signal: controller.signal }), controller.signal);
        if (image) return encodeScreenshot(image, { quality });
      }
      if (fallbackPending) throw captureError('A screen capture is still finishing. Try again in a moment.', 'SCREEN_CAPTURE_BUSY');
      const size = target.size || target.bounds;
      const longEdge = Math.max(size.width, size.height);
      const ratio = Math.min(target.scaleFactor || 1, profileFor(quality).edge / longEdge);
      // Ask for real HiDPI pixels where available, with a fixed allocation cap.
      const pending = Promise.resolve(capturer.getSources({ types: ['screen'], thumbnailSize: {
        width: Math.max(1, Math.round(size.width * ratio)), height: Math.max(1, Math.round(size.height * ratio))
      } }));
      fallbackPending = pending;
      pending.then(() => { if (fallbackPending === pending) fallbackPending = null; },
        () => { if (fallbackPending === pending) fallbackPending = null; });
      const sources = await waitWithSignal(pending, controller.signal);
      const source = sources.find(s => String(s.display_id) === String(target.id)) || (sources.length === 1 ? sources[0] : null);
      if (!source?.thumbnail || source.thumbnail.isEmpty()) throw captureError('No usable screen image was available. Check Screen Recording access or type the question.');
      return encodeScreenshot(source.thumbnail, { quality, legacyLongEdge: Math.min(LEGACY_LONG_EDGE_PX, longEdge) });
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
  };
}
const captureScreenshot = createScreenCapture();
function makeScreenshotThumbnail(bytes) {
  const image = nativeImage.createFromBuffer(bytes);
  const { width, height } = image.getSize();
  return image.resize(width >= height ? { width: Math.min(width, 256) } : { height: Math.min(height, 256) }).toJPEG(75);
}
module.exports = { captureScreenshot, createScreenCapture, encodeScreenshot, captureMacNative, makeScreenshotThumbnail,
  MAX_LONG_EDGE_PX, MAX_DATA_URL_BYTES, CAPTURE_TIMEOUT_MS };
