/* Pointer-captured gestures keep transparent, click-through windows draggable.
 * Controls, selectable text and scrollbars retain their normal mouse behavior. */
(function (root) {
  const textTypes = new Set(['text', 'email', 'number', 'password', 'search', 'tel', 'url']);

  function isTextEntryTarget(target) {
    if (!target || target.closest?.('[inert]') || target.matches?.(':disabled') || target.readOnly) return false;
    if (target.localName === 'input') return textTypes.has(target.type);
    return target.localName === 'textarea' || target.isContentEditable === true;
  }

  function install({ cue, document = root.document, window = root, onKeyboardChange = () => {} }) {
    const html = document.documentElement;
    const mac = cue.platform === 'darwin';
    let presence = mac;
    const surfaces = '#toolbar, #panel-wrap, #transcript-sidebar, #settings, #onboard, #consent, #sessions, #meeting-modes';
    const mouseAreas = `${surfaces}, #cue-files[open], #typing-choice, #copy-selection, #service-notice, #settings-scrim, #onboard-scrim, #consent-scrim, #sessions-scrim, #modes-scrim, #answer-image-viewer[open], .model-menu, .meeting-mode-menu, .window-resize-handle`;
    const controls = 'button, input, textarea, select, option, a, label, summary, #input-area, [role="button"], [contenteditable]:not([contenteditable="false"]), [data-no-window-drag]';
    let ignoring = null;
    let press = null;
    let point;

    // DOM focus alone isn't evidence of keyboard ownership on macOS.
    // Keep the actual request so a late reply cannot re-arm a cancelled edit.
    let keyboardRequest = null;
    if (mac) html.dataset.keyboardFocus = 'passive';
    const choice = mac && document.getElementById('typing-choice');
    let offeredField = null;

    function dismissChoice() {
      if (!offeredField) return;
      offeredField = null;
      choice.hidePopover();
    }

    function offerTyping(field) {
      if (!field.isConnected || !field.getClientRects().length || !isTextEntryTarget(field)) return;
      offeredField = field;
      choice.showPopover();
      const rect = field.getBoundingClientRect();
      const panel = field.closest(surfaces).getBoundingClientRect();
      const left = Math.min(rect.left, panel.right - choice.offsetWidth - 6, window.innerWidth - choice.offsetWidth - 6);
      const above = rect.top - choice.offsetHeight - 6;
      choice.style.left = Math.max(6, left) + 'px';
      choice.style.top = (above >= 6 ? above : rect.bottom + 6) + 'px';
    }

    function releaseKeyboard() {
      dismissChoice();
      if (!keyboardRequest) return;
      keyboardRequest = null;
      html.dataset.keyboardFocus = 'passive';
      if (isTextEntryTarget(document.activeElement)) document.activeElement.blur();
      onKeyboardChange();
      void cue.setKeyboardFocus(false).catch(() => {}); // The window may already be closing.
    }

    function setPresence(enabled) {
      if (!mac || presence === enabled) return;
      releaseKeyboard();
      presence = enabled;
      if (enabled) {
        if (isTextEntryTarget(document.activeElement)) document.activeElement.blur();
        html.dataset.keyboardFocus = 'passive';
      } else {
        delete html.dataset.keyboardFocus;
      }
      onKeyboardChange();
    }

    async function requestKeyboard(field) {
      if (keyboardRequest) return;
      const request = cue.setKeyboardFocus(true);
      keyboardRequest = request;
      field.focus({ preventScroll: true });
      const granted = await request.catch(() => false);
      if (request !== keyboardRequest) return;
      if (!granted || !isTextEntryTarget(document.activeElement)) {
        releaseKeyboard();
        return;
      }
      html.dataset.keyboardFocus = 'editing';
      onKeyboardChange();
    }

    function handleKeyboardPress(event) {
      if (offeredField && !choice.contains(event.target)) dismissChoice();
      const primary = event.button === 0 && !(mac && event.ctrlKey);
      const padding = event.target.id === 'input-area';
      const field = padding ? document.getElementById('input') : event.target;
      if (primary && isTextEntryTarget(field)) {
        if (presence && !keyboardRequest) {
          // Even a double click in a field is passive. Only the separate
          // action can transfer keyboard ownership from the foreground app.
          event.preventDefault();
          press.offer = { field, target: event.target };
        } else if (padding) {
          event.preventDefault();
          field.focus({ preventScroll: true });
        }
      } else if (keyboardRequest) {
        press.yieldingKeyboard = true;
        releaseKeyboard();
      }
    }

    function setIgnore(value) {
      if (press && value) return;
      if (value === ignoring) return;
      ignoring = value;
      cue.setIgnoreMouse(value);
    }

    function refresh() {
      if (press || point === undefined) return;
      const target = point && document.elementFromPoint(point.x, point.y);
      setIgnore(!target?.closest(mouseAreas));
    }

    function updateIgnore(event) {
      // Keep just the last local position, never a DOM event or its target.
      // A forwarded macOS mousemove with buttons=0 isn't a release.
      if (event && (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY))) return;
      point = event && { x: event.clientX, y: event.clientY };
      refresh();
    }

    function overScrollbar(target, event) {
      // Let native scrollbars receive the press, including overlay scrollbars.
      for (let el = target; el && el !== html; el = el.parentElement) {
        const rect = el.getBoundingClientRect();
        if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(window.getComputedStyle(el).overflowY) && event.clientX >= rect.right - 12) return true;
        if (el.scrollWidth > el.clientWidth && /auto|scroll/.test(window.getComputedStyle(el).overflowX) && event.clientY >= rect.bottom - 12) return true;
      }
      return false;
    }

    function begin(event) {
      if (!event.isTrusted || event.isPrimary === false || press) return;
      const target = event.target;
      if (!target.closest?.(mouseAreas)) return;
      // Text selection, sliders, buttons and scrollbars need their native
      // release even if the pointer crosses into a transparent gutter.
      press = { pointerId: event.pointerId, moving: false };
      handleKeyboardPress(event);
      updateIgnore(event);
      setIgnore(false);
      if (event.button !== 0 || (mac && event.ctrlKey)) return;
      const handle = target.closest('.window-resize-handle');
      const edge = handle?.dataset.resize;
      if (!handle) {
        if (!target.closest(surfaces) || target.closest(controls)) return;
        if (window.getComputedStyle(target).userSelect === 'text' || overScrollbar(target, event)) return;
      }
      event.preventDefault();
      try { html.setPointerCapture(event.pointerId); }
      catch { finish(); return; } // Pointer was cancelled before capture.
      press.moving = true;
      html.dataset.windowInteraction = edge ? 'resize' : 'drag';
      html.style.setProperty('--interaction-cursor', edge ? `${edge}-resize` : 'grabbing');
      cue.windowInteractionStart(edge ? { kind: 'resize', edge } : { kind: 'drag' });
    }

    function finish(event) {
      if (!press || (event?.pointerId != null && event.pointerId !== press.pointerId)) return;
      const { pointerId, moving, offer } = press;
      press = null;
      if (presence && offer && event?.type === 'pointerup' && event.target === offer.target) offerTyping(offer.field);
      if (event?.type === 'pointercancel') releaseKeyboard();
      if (moving) {
        delete html.dataset.windowInteraction;
        html.style.removeProperty('--interaction-cursor');
        cue.windowInteractionEnd();
        if (html.hasPointerCapture(pointerId)) html.releasePointerCapture(pointerId);
      }
      if (event?.clientX != null && event.type !== 'pointercancel') updateIgnore(event);
      else refresh();
    }

    document.addEventListener('pointerdown', begin, true);
    document.addEventListener('pointermove', updateIgnore);
    document.addEventListener('mousemove', updateIgnore); // forwarded while click-through
    document.addEventListener('pointerup', finish, true);
    document.addEventListener('mouseup', event => { if (!event.buttons) finish(event); }, true);
    document.addEventListener('pointercancel', finish, true);
    html.addEventListener('lostpointercapture', event => { if (press?.moving) finish(event); });
    window.addEventListener('blur', () => {
      // Yielding the keyboard on pointer-down must not release the pointer.
      if (press?.yieldingKeyboard) { press.yieldingKeyboard = false; return; }
      releaseKeyboard();
      finish();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { releaseKeyboard(); finish(); }
    });
    if (mac) {
      document.getElementById('type-in-cue').addEventListener('click', event => {
        if (!presence || !event.isTrusted || !offeredField) return;
        const field = offeredField;
        dismissChoice();
        if (field.isConnected && field.getClientRects().length && isTextEntryTarget(field)) {
          void requestKeyboard(field);
        }
      });
      window.addEventListener('resize', dismissChoice);
      document.addEventListener('scroll', dismissChoice, { capture: true, passive: true });
      document.addEventListener('focusin', event => {
        if (presence && !keyboardRequest && isTextEntryTarget(event.target)) event.target.blur();
      });
      document.addEventListener('focusout', event => {
        if (!keyboardRequest || isTextEntryTarget(event.relatedTarget)) return;
        // Arrow-key navigation in a model combobox stays in the same editor.
        if (event.relatedTarget?.closest?.('#model-menu')) return;
        releaseKeyboard();
      });
    }
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && press?.moving) finish(); });

    // Surfaces can appear or disappear under a stationary pointer. Watch
    // the frames only, so streamed answer text doesn't trigger rechecks.
    setIgnore(false);
    cue.on('window:hit-test', updateIgnore);
    if (window.ResizeObserver) {
      const observer = new window.ResizeObserver(refresh);
      const frames = mouseAreas + ', #cue-files, #answer-image-viewer, #opacity-popover, #theme-menu';
      for (const el of document.querySelectorAll(frames)) observer.observe(el);
    }
    document.addEventListener('transitionend', event => {
      if (event.target.id === 'transcript-sidebar' && event.propertyName === 'transform') refresh();
    });
    return { setIgnore, refresh, releaseKeyboard, setPresence };
  }

  if (typeof module === 'object' && module.exports) module.exports = { install };
  else root.CueWindowInteractions = { install };
})(typeof window === 'object' ? window : globalThis);
