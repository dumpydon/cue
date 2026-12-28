(function (root) {
  const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  function formatTimestamp(value) {
    if (!Number.isFinite(value) || !Number.isFinite(new Date(value).getTime())) return 'Date unavailable';
    return `${time.format(value)} · ${date.format(value).toUpperCase()}`;
  }

  function timestamp(value) {
    const node = root.document.createElement('time');
    const text = formatTimestamp(value);
    node.textContent = text;
    if (text !== 'Date unavailable') node.dateTime = new Date(value).toISOString();
    return node;
  }

  function install({ cue, document = root.document, icon, onOpen }) {
    const viewer = document.getElementById('answer-image-viewer');
    const fullImage = viewer.querySelector('img');
    const imageArea = viewer.querySelector('.answer-image-scroll');
    const imageStatus = viewer.querySelector('[role="status"]');
    const zoom = document.getElementById('answer-image-zoom');
    const metadata = document.getElementById('answer-image-meta');
    const copy = document.getElementById('answer-image-copy');
    const copyIcon = copy.querySelector('.answer-image-copy-icon');
    const copyLabel = copy.querySelector('.answer-image-copy-label');
    document.getElementById('answer-image-close').innerHTML = icon('x', { size: 16 });
    let opener = null, viewVersion = 0, copyCurrent = null;
    const deferred = new Map();
    const observer = new root.IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        const load = deferred.get(target);
        observer.unobserve(target);
        deferred.delete(target);
        if (target.isConnected) load?.();
      }
    });
    const prune = new root.MutationObserver(() => {
      for (const element of deferred.keys()) {
        if (element.isConnected) continue;
        observer.unobserve(element);
        deferred.delete(element);
      }
      if (viewer.open && opener && !opener.isConnected) viewer.close();
    });
    for (const id of ['messages', 'sessions-content']) prune.observe(document.getElementById(id), { childList: true });

    function whenVisible(element, load) {
      deferred.set(element, load);
      observer.observe(element);
    }

    function element(tag, className, text) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    }

    function setActualSize(actual) {
      imageArea.classList.toggle('actual-size', actual);
      imageArea.scrollTop = 0; imageArea.scrollLeft = 0;
      zoom.textContent = actual ? 'Fit to window' : 'Actual size';
      zoom.setAttribute('aria-pressed', String(actual));
    }
    function syncImageScale() {
      if (!fullImage.naturalWidth) return;
      const scale = root.devicePixelRatio || 1;
      fullImage.style.setProperty('--image-width', `${fullImage.naturalWidth / scale}px`);
      fullImage.style.setProperty('--image-height', `${fullImage.naturalHeight / scale}px`);
    }
    function setCopyState(label, glyph = 'copy-message') {
      copyLabel.textContent = label;
      copyIcon.innerHTML = icon(glyph, { size: 15 });
      copy.setAttribute('aria-label', label);
    }
    copy.addEventListener('click', async () => {
      if (!copyCurrent) return;
      const version = viewVersion;
      const isCurrent = () => version === viewVersion && viewer.open;
      copy.disabled = true;
      try {
        await copyCurrent();
        if (isCurrent()) setCopyState('Image copied', 'check');
      } catch {
        if (isCurrent()) setCopyState('Copy failed. Try again');
      } finally {
        if (isCurrent()) copy.disabled = false;
      }
    });
    root.addEventListener('resize', syncImageScale);
    cue.on('window:zoom-changed', syncImageScale);
    zoom.addEventListener('click', () => setActualSize(!imageArea.classList.contains('actual-size')));
    viewer.addEventListener('click', event => { if (event.target === viewer || event.target === imageArea) viewer.close(); });
    viewer.addEventListener('close', () => {
      if (viewer.open) return;
      viewVersion++;
      fullImage.removeAttribute('src');
      copyCurrent = null;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
      opener = null;
    });

    async function showScreenshot(button, read, copyImage, title = 'Screenshot used') {
      const version = ++viewVersion;
      const isCurrent = () => version === viewVersion && viewer.open;
      opener = button;
      document.getElementById('answer-image-title').textContent = title;
      copy.hidden = !copyImage;
      fullImage.removeAttribute('src');
      fullImage.hidden = true; zoom.disabled = true; setActualSize(false);
      metadata.hidden = true; copy.disabled = true; copyCurrent = null;
      setCopyState('Copy image');
      imageStatus.textContent = 'Loading screenshot…'; imageStatus.hidden = false;
      viewer.showModal(); onOpen();
      try {
        const url = await read('screenshot');
        if (!isCurrent()) return;
        if (!url) throw Error('Missing image');
        fullImage.src = url;
        await fullImage.decode();
        if (!isCurrent()) return;
        syncImageScale();
        const base64 = url.slice(url.indexOf(',') + 1);
        const bytes = base64.length / 4 * 3 - (base64.endsWith('==') ? 2 : Number(base64.endsWith('=')));
        metadata.textContent = `${fullImage.naturalWidth} × ${fullImage.naturalHeight} px · ${(bytes / 1000).toFixed(1)} KB`;
        metadata.hidden = false; fullImage.hidden = false; zoom.disabled = false; imageStatus.hidden = true;
        copyCurrent = copyImage; copy.disabled = !copyImage;
      } catch {
        if (isCurrent()) imageStatus.textContent = 'This saved screenshot is unavailable.';
      }
    }

    function screenshot(read, copyImage) {
      const button = element('button', 'answer-input-thumbnail');
      button.type = 'button'; button.setAttribute('aria-label', 'Open screenshot used for this answer');
      button.setAttribute('aria-haspopup', 'dialog');
      const fallback = element('span', 'answer-input-image-label');
      fallback.innerHTML = icon('monitor', { size: 16 });
      fallback.append(document.createTextNode('Screenshot'));
      const img = element('img'); img.alt = ''; img.decoding = 'async'; img.hidden = true;
      button.append(fallback, img);
      button.addEventListener('click', () => void showScreenshot(button, read, copyImage));
      whenVisible(button, async () => {
        const url = await read('thumbnail');
        if (!url || !button.isConnected) return;
        img.src = url;
        try { await img.decode(); img.hidden = false; fallback.hidden = true; } catch { /* Full image can still be opened. */ }
      });
      return button;
    }

    function conversation(read) {
      const details = element('details', 'answer-input-conversation');
      const summary = element('summary');
      const label = element('span', 'answer-input-label', 'Conversation used');
      const preview = element('span', 'answer-input-preview', 'Transcript excerpt');
      const chevron = element('span', 'answer-input-chevron');
      chevron.innerHTML = icon('chevron-down', { size: 13 }); chevron.setAttribute('aria-hidden', 'true');
      summary.append(label, preview, chevron);
      const body = element('div', 'answer-input-transcript', 'Loading transcript…');
      body.tabIndex = 0; body.setAttribute('role', 'region'); body.setAttribute('aria-label', 'Transcript used for this answer');
      details.append(summary, body);

      let transcriptRequest, expanded = false;
      const load = () => transcriptRequest ||= read('transcript');
      const speaker = turn => turn.channel === 'you' ? 'You' : 'Them';
      whenVisible(summary, async () => {
        const transcript = await load();
        if (!transcript) { preview.textContent = 'Transcript unavailable'; return; }
        const turn = transcript.turns.findLast(turn => turn.channel === 'them') || transcript.turns.at(-1);
        preview.textContent = `${speaker(turn)}${turn.partial ? ' (provisional)' : ''} · ${turn.text.replace(/\s+/g, ' ').trim()}`;
      });
      details.addEventListener('toggle', async () => {
        if (!details.open || expanded) return;
        expanded = true;
        const transcript = await load();
        if (!transcript) { body.textContent = 'This saved transcript is unavailable.'; return; }
        body.replaceChildren();
        if (transcript.omitted) body.append(element('p', 'answer-input-omitted', 'Earlier conversation was omitted from this request.'));
        for (const turn of transcript.turns) {
          const row = element('div', 'answer-input-turn');
          row.append(element('strong', '', speaker(turn) + (turn.partial ? ' · provisional' : '')), element('p', '', turn.text));
          body.append(row);
        }
      });
      return details;
    }

    function create(chatId, { id, inputs }) {
      if (!inputs?.screenshot && !inputs?.transcript) return null;
      const read = kind => cue.chatInput(chatId, id, kind).catch(() => null);
      const area = element('div', 'answer-inputs');
      area.setAttribute('role', 'group'); area.setAttribute('aria-label', 'Inputs used for this answer');
      area.dataset.noWindowDrag = '';
      if (inputs.screenshot) {
        for (let index = 0; index < (inputs.imageCount || 1); index++) {
          area.append(screenshot(kind => read(index ? kind + '-' + index : kind), () => cue.copyChatScreenshot(chatId, id, index)));
        }
      }
      if (inputs.transcript) area.append(conversation(read));
      return area;
    }

    return { create, preview: (button, url, title) => showScreenshot(button, () => url, null, title), isViewerOpen: () => viewer.open };
  }
  if (typeof module === 'object' && module.exports) module.exports = { formatTimestamp };
  else root.CueAnswerInputs = { install, formatTimestamp, timestamp };
})(typeof window === 'object' ? window : globalThis);
