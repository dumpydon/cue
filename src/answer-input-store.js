const fs = require('node:fs');
const files = fs.promises;
const path = require('node:path');

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const JPEG_PREFIX = 'data:image/jpeg;base64,';
const MAX_THUMBNAIL_BYTES = 128 * 1024;
const MAX_TRANSCRIPT_BYTES = 384 * 1024;
const MAX_PENDING = 4;

function isJPEG(bytes) {
  return Buffer.isBuffer(bytes) && bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8 &&
    bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9;
}

function validTranscript(value) {
  if (typeof value?.omitted !== 'boolean' || !Array.isArray(value.turns) || !value.turns.length || value.turns.length > 200) return false;
  return value.turns.every(turn => ['you', 'them'].includes(turn?.channel) && typeof turn.partial === 'boolean' &&
    typeof turn.text === 'string' && turn.text.length > 0 && turn.text.length <= 6000) &&
    value.turns.reduce((sum, turn) => sum + turn.text.length, 0) <= 48000;
}

async function writeFile(directory, name, contents) {
  const file = await files.open(path.join(directory, name), 'wx', 0o600);
  try { await file.writeFile(contents); await file.sync(); }
  finally { await file.close(); }
}

async function readFile(directory, name, maxBytes) {
  const filename = path.join(directory, name);
  const stat = await files.lstat(filename);
  if (!stat.isFile() || !stat.size || stat.size > maxBytes) return null;
  return files.readFile(filename);
}

// Per-exchange sidecars stay out of the frequently rewritten chat JSON and
// out of inference. Renaming the staging directory publishes one complete set.
function createAnswerInputStore({ directory, makeThumbnail, maxImageDataUrlBytes }) {
  const staging = path.join(directory, '.staging');
  const pending = new Map();
  // The main process owns the app instance lock. Staging from an earlier
  // crash has no readable history entry and can be reclaimed here.
  const cleanup = files.rm(staging, { recursive: true, force: true }).catch(() => {});

  function folder({ chatId, exchangeId }) {
    if (typeof chatId !== 'string' || typeof exchangeId !== 'string' || !UUID.test(chatId) || !UUID.test(exchangeId)) return null;
    return path.join(directory, chatId, exchangeId);
  }

  async function write(target, { imageDataUrl, attachmentImages = [], transcript }) {
    const images = [...attachmentImages, imageDataUrl].filter(url => typeof url === 'string' &&
      url.startsWith(JPEG_PREFIX) && url.length <= maxImageDataUrlBytes)
      .slice(0, 7).map(url => Buffer.from(url.slice(JPEG_PREFIX.length), 'base64')).filter(isJPEG);
    const screenshot = images.length > 0, conversation = validTranscript(transcript);
    if (!screenshot && !conversation) return null;

    await cleanup;
    await files.mkdir(staging, { recursive: true, mode: 0o700 });
    await files.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    const temp = await files.mkdtemp(path.join(staging, 'exchange-'));
    try {
      for (const [index, image] of images.entries()) {
        const suffix = index ? '-' + index : '';
        await writeFile(temp, 'screen' + suffix + '.jpg', image);
        // The original stays available if thumbnail generation fails.
        let thumb;
        try { thumb = makeThumbnail(image); } catch { /* Use the image button's fallback. */ }
        if (isJPEG(thumb) && thumb.length <= MAX_THUMBNAIL_BYTES) await writeFile(temp, 'thumbnail' + suffix + '.jpg', thumb);
      }
      if (conversation) await writeFile(temp, 'transcript.json', JSON.stringify({ version: 1, ...transcript }));
      await files.rename(temp, target);
      return { screenshot, transcript: conversation, ...(images.length > 1 && { imageCount: images.length }) };
    } finally { await files.rm(temp, { recursive: true, force: true }).catch(() => {}); }
  }

  return {
    describe(ref) {
      const target = folder(ref);
      if (!target) return null;
      const screenshot = fs.existsSync(path.join(target, 'screen.jpg'));
      const transcript = fs.existsSync(path.join(target, 'transcript.json'));
      if (!screenshot && !transcript) return null;
      let count = Number(screenshot);
      while (count > 0 && count < 7 && fs.existsSync(path.join(target, 'screen-' + count + '.jpg'))) count++;
      return { screenshot, transcript, ...(count > 1 && { imageCount: count }) };
    },
    async save(ref, input) {
      if (!input.imageDataUrl && !input.attachmentImages?.length && !input.transcript) return null;
      const target = folder(ref);
      if (!target) throw Error('Invalid answer input reference.');
      if (pending.has(target)) return pending.get(target);
      if (pending.size >= MAX_PENDING) throw Error('Answer input storage is busy.');
      const task = write(target, input).finally(() => pending.delete(target));
      pending.set(target, task);
      return task;
    },
    async read(ref, kind) {
      const target = folder(ref);
      if (!target) return null;
      try {
        if (kind === 'transcript') {
          const bytes = await readFile(target, 'transcript.json', MAX_TRANSCRIPT_BYTES);
          const value = bytes && JSON.parse(bytes.toString('utf8'));
          return value?.version === 1 && validTranscript(value) ? { turns: value.turns, omitted: value.omitted } : null;
        }
        const key = /^(thumbnail|screenshot)(-[1-6])?$/.exec(kind);
        if (!key) return null;
        const preview = key[1] === 'thumbnail';
        const bytes = await readFile(target, (preview ? 'thumbnail' : 'screen') + (key[2] || '') + '.jpg', preview ? MAX_THUMBNAIL_BYTES : maxImageDataUrlBytes * 3 / 4);
        return isJPEG(bytes) ? JPEG_PREFIX + bytes.toString('base64') : null;
      } catch { return null; }
    },
    get pending() { return pending.size > 0; },
    flush() { return Promise.allSettled(pending.values()); },
  };
}

module.exports = { createAnswerInputStore };
