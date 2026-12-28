// One short-lived picker for the overlay. Paths stay in main. Only the
// isolated preload can navigate a row or redeem a selection for its purpose.
const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { EXTENSIONS } = require('./mode-files');

const filters = {
  attachment: ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'avif', 'heic', 'heif', 'tif', 'tiff', 'pdf'],
  modes: EXTENSIONS,
  profile: ['pdf', 'docx'],
  model: ['bin']
};
const maxBytes = 15_000_000;

function createFilePicker(getPath) {
  let current;
  function reset() { current = null; }

  async function list(kind, trail) {
    const state = current = { kind, trail, id: randomUUID() };
    const parent = trail.at(-1);
    if (!parent) {
      state.rows = ['Downloads', 'Desktop', 'Documents', 'Pictures'].map(name =>
        ({ name, directory: true, location: getPath(name.toLowerCase()) }));
    } else {
      const entries = await fs.readdir(parent.location, { withFileTypes: true });
      state.rows = entries.filter(item => !item.name.startsWith('.') &&
        (item.isDirectory() || (item.isFile() && filters[kind].includes(path.extname(item.name).slice(1).toLowerCase()))))
        .map(item => ({ name: item.name, directory: item.isDirectory(), location: path.join(parent.location, item.name) }))
        .sort((a, b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name));
    }
    return { id: state.id, title: parent?.name || 'Choose a file', back: !!parent,
      rows: state.rows.map(({ name, directory }) => ({ name, directory })) };
  }

  async function select(id, index) {
    const state = current;
    if (!state?.rows || state.id !== id) throw Error('Reopen the file chooser.');
    const { kind, trail, rows } = state;
    if (index === 'back') return list(kind, trail.slice(0, -1));
    if (!Number.isInteger(index) || !rows[index]) throw Error('Choose a listed item.');
    const item = rows[index];
    const location = await fs.realpath(item.location);
    if (current !== state || (trail.length && location !== item.location)) throw Error('This item moved. Reopen the chooser.');
    if (item.directory) return list(kind, trail.concat({ ...item, location }));
    const info = await fs.lstat(location);
    if (!info.isFile() || current !== state) throw Error('Choose a regular file.');
    reset();
    if (kind !== 'attachment') {
      current = { kind, location, token: randomUUID() };
      return { token: current.token };
    }
    if (!info.size || info.size > maxBytes) throw Error('Choose a file up to 15 MB.');
    const handle = await fs.open(location, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const bytes = Buffer.alloc(info.size);
      const { bytesRead } = await handle.read(bytes);
      if (bytesRead !== info.size) throw Error('File changed. Try again.');
      return { name: item.name, bytes };
    } finally { await handle.close(); }
  }

  function consume(kind, token) {
    if (!token || token !== current?.token || kind !== current.kind) throw Error('Choose the file again.');
    const location = current.location;
    reset();
    return location;
  }

  function open(kind) {
    if (!Object.hasOwn(filters, kind)) throw Error('Unknown file type.');
    return list(kind, []);
  }
  return { open, select, consume, reset };
}
module.exports = { createFilePicker };
