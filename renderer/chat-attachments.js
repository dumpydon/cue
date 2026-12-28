/* Prepare each draft attachment locally, reusing its encoded image for previews. */
window.CueChatAttachments = (() => {
  const maxBytes = 15000000;
  const pdfAssets = new URL('vendor/pdf/', document.baseURI);
  const $ = id => document.getElementById(id);
  const kb = bytes => Math.floor(bytes / 1000).toLocaleString() + ' KB';

  async function encodeCanvas(canvas, cue, quality) {
    try {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw Error('Could not read the image pixels.');
      return await cue.encodeAttachment(new Uint8Array(await blob.arrayBuffer()), quality);
    } finally { canvas.width = canvas.height = 0; }
  }

  async function readImage(file, cue, quality) {
    let bitmap;
    try { bitmap = await createImageBitmap(file); }
    catch {
      if (cue.platform === 'darwin') return cue.convertImageAttachment(new Uint8Array(await file.arrayBuffer()), quality);
      throw Error('This image format could not be decoded. Export it as PNG, JPEG or WebP.');
    }
    const scale = Math.min(1, 3072 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    try {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.fillStyle = 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    } finally { bitmap.close(); }
    return encodeCanvas(canvas, cue, quality);
  }

  function pageRange(value, total) {
    if (!value.trim()) return [1, total];
    const match = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(value.trim());
    const start = Number(match?.[1]), end = Number(match?.[2] || start);
    if (!start || start > end || end > total) throw Error('Choose a page or range between 1 and ' + total + '.');
    return [start, end];
  }

  async function readPdf(file, quality, cue, range, signal, progress) {
    const pdf = await import(new URL('pdf.min.mjs', pdfAssets).href);
    pdf.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', pdfAssets).href;
    const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false,
      cMapUrl: new URL('cmaps/', pdfAssets).href, cMapPacked: true, standardFontDataUrl: new URL('standard_fonts/', pdfAssets).href });
    const stop = () => { void task.destroy().catch(() => {}); };
    signal.addEventListener('abort', stop, { once: true });
    const images = [], pages = [];
    let length = 0;
    try {
      signal.throwIfAborted();
      const doc = await task.promise;
      const [start, end] = pageRange(range, doc.numPages);
      const label = start === end ? 'p. ' + start : 'pp. ' + start + '–' + end;
      if (end - start >= 40) throw Error(doc.numPages + ' pages. Choose up to 40 pages per message.');
      const visualOps = new Set(['paintImageXObject','paintInlineImageXObject','paintImageMaskXObject','paintImageXObjectRepeat',
        'paintFormXObjectBegin','constructPath','shadingFill'].map(key => pdf.OPS[key]));
      for (let n = start; n <= end; n++) {
        signal.throwIfAborted();
        progress('Reading page ' + n + ' of ' + doc.numPages);
        const page = await doc.getPage(n);
        const content = await page.getTextContent();
        const text = content.items.map(item => (item.str || '') + (item.hasEOL ? '\n' : ' ')).join('').trim();
        const operators = await page.getOperatorList();
        const painted = operators.fnArray.map((op, i) => visualOps.has(op) ? i : -1).filter(i => i >= 0);
        const visual = !text || painted.length > 0;
        if (visual) {
          if (images.length >= 6) throw Error('Choose a smaller range with up to six illustrated or scanned pages.');
          let edge = { economy: 1280, balanced: 2048, detail: 3072 }[quality] || 2048;
          // A scan with one full-page raster gains no detail from upsampling.
          if (!text && painted.length === 1 && operators.fnArray[painted[0]] === pdf.OPS.paintImageXObject) {
            const [, width, height] = operators.argsArray[painted[0]];
            if (width > 0 && height > 0) edge = Math.min(edge, Math.max(width, height));
          }
          const bounds = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: edge / Math.max(bounds.width, bounds.height) });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
          await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
          images.push(await encodeCanvas(canvas, cue, quality));
        }
        const section = '[Page ' + n + (visual ? ', image ' + images.length : '') + ']\n' + text;
        length += section.length + 2;
        if (length > 96000) throw Error('Choose a shorter page range to fit the text budget.');
        pages.push(section);
        page.cleanup();
      }
      return { text: pages.join('\n\n'), images, label };
    } finally { signal.removeEventListener('abort', stop); await task.destroy(); }
  }

  function install({ cue, quality, showStatus, openImage }) {
    const picker = $('attachment-file'), tray = $('attachment-preview');
    const entries = new Set();
    const labels = {
      economy: { short: 'ECO', full: 'Economy compression' },
      balanced: { short: 'BAL', full: 'Balanced compression' },
      detail: { short: 'HD', full: 'High detail compression' }
    };
    let work = Promise.resolve();

    function remove(entry) {
      clearTimeout(entry.timer);
      entry.controller?.abort();
      entry.card.remove();
      entries.delete(entry);
      tray.hidden = !entries.size;
    }
    function clear() { for (const entry of entries) remove(entry); }

    function prepare(entry) {
      const { file, name, range, status, documentInfo, open, img, kind } = entry;
      const pdf = !range.parentElement.hidden;
      clearTimeout(entry.timer);
      entry.controller?.abort();
      const controller = entry.controller = new AbortController();
      const { signal } = controller;
      entry.ready = null;
      open.disabled = true;
      documentInfo.hidden = true;
      status.classList.remove('ready');
      status.removeAttribute('title');
      status.textContent = 'Preparing…';
      const report = message => { if (!signal.aborted) status.textContent = message; };
      async function run() {
        if (signal.aborted) return;
        try {
          const mode = quality();
          const { text, images, label } = pdf ? await readPdf(file, mode, cue, range.value, signal, report)
            : { text: '', images: [await readImage(file, cue, mode)], label: '' };
          if (signal.aborted) return;
          const tokens = text ? await cue.attachmentTextTokens(text) : 0;
          if (signal.aborted) return;
          const bytes = new TextEncoder().encode(text).length + images.reduce((sum, url) => {
            const length = url.length - url.indexOf(',') - 1;
            return sum + length / 4 * 3 - (url.endsWith('==') ? 2 : Number(url.endsWith('=')));
          }, 0);
          entry.ready = { name: name.slice(0, 250) + (label ? ' (' + label + ')' : ''), size: file.size, text, images };
          if (images.length) {
            img.src = images[0]; img.hidden = false; kind.hidden = true; open.disabled = false;
          } else {
            img.removeAttribute('src'); img.hidden = true; kind.hidden = false;
          }
          const sizeChange = kb(file.size) + ' → ' + kb(bytes);
          status.title = labels[mode].full + ' · ' + sizeChange;
          status.classList.add('ready');
          report(labels[mode].short + ' · ' + sizeChange);
          if (pdf) {
            documentInfo.textContent = [label, tokens && tokens.toLocaleString() + ' text tokens'].filter(Boolean).join(' · ');
            documentInfo.hidden = false;
          }
        } catch (error) {
          if (!signal.aborted) { img.removeAttribute('src'); img.hidden = true; kind.hidden = false; report(error.message || 'Unable to prepare attachment.'); }
        }
      }
      // Serialize expensive decodes and debounce PDF page-range edits.
      entry.timer = setTimeout(() => { work = work.then(run); }, pdf ? 150 : 0);
    }

    function add(files, { pasted = false } = {}) {
      for (const file of files) {
        if (!file.size || file.size > maxBytes) { showStatus('Choose a nonempty image or PDF up to 15 MB.'); continue; }
        if (entries.size >= 6) { showStatus('Attach up to six files per message.'); break; }
        const card = $('attachment-card').content.firstElementChild.cloneNode(true);
        const open = card.querySelector('.attachment-open'), range = card.querySelector('input');
        // Clipboard bitmaps can arrive with a generic name and no source file.
        const screenshot = pasted && file.type.startsWith('image/') && /^image\.[a-z0-9]+$/i.test(file.name) &&
          !cue.attachmentIsDiskFile(file);
        const name = screenshot ? file.name.replace(/^image/i, 'screenshot') : file.name;
        const entry = { file, name, card, open, range, img: open.querySelector('img'),
          kind: open.querySelector('span'), status: card.querySelector('.attachment-status'),
          documentInfo: card.querySelector('.attachment-document-info') };
        const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        entry.kind.textContent = pdf ? 'PDF' : 'Image';
        card.querySelector('.attachment-name').textContent = name;
        range.parentElement.hidden = !pdf;
        range.oninput = () => prepare(entry);
        open.setAttribute('aria-label', 'Preview ' + name);
        open.onclick = () => { if (entry.ready?.images.length) openImage(open, entry.ready.images[0], name); };
        const cross = card.querySelector('.attachment-remove');
        cross.setAttribute('aria-label', 'Remove ' + name);
        cross.onclick = () => { remove(entry); };
        entries.add(entry); tray.append(card); tray.hidden = false;
        prepare(entry);
      }
    }
    $('attachment-add').onclick = () => cue.pickAttachment().catch(() => showStatus('Could not open the file chooser.'));
    picker.onchange = () => { add(picker.files); picker.value = ''; };
    $('input').addEventListener('paste', event => {
      if (event.clipboardData?.files.length) {
        event.preventDefault();
        add(event.clipboardData.files, { pasted: true });
      }
    });
    return { clear, refresh() { entries.forEach(prepare); },
      consume(sent) { for (const e of entries) if (sent.includes(e.ready)) remove(e); },
      get value() { return entries.size ? Array.from(entries, e => e.ready) : null; },
      get pending() { return Array.from(entries).some(e => !e.ready); } };
  }
  return { install };
})();
