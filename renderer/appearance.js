(function (root) {
  const { themes, normalize } = root.CueAppearanceModel;
  const cacheKey = 'cue.appearance';
  function apply(value) {
    const theme = normalize(value);
    document.documentElement.dataset.cueTheme = theme;
    try { localStorage.setItem(cacheKey, theme); } catch (_) { /* Settings remain authoritative. */ }
    return theme;
  }
  try { apply(localStorage.getItem(cacheKey)); } catch (_) { apply(); }
  function install({ button, menu, save, onError = () => {} }) {
    let current = normalize(document.documentElement.dataset.cueTheme), pending = false;
    const options = themes.map(theme => {
      const option = document.createElement('button');
      option.type = 'button'; option.dataset.themeChoice = theme.id;
      option.setAttribute('role', 'menuitemradio');
      const swatches = document.createElement('span'); swatches.className = 'theme-swatches';
      swatches.dataset.preview = theme.id; swatches.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 3; i++) swatches.append(document.createElement('i'));
      const label = document.createElement('span'); label.textContent = theme.label;
      const check = document.createElement('span'); check.className = 'theme-check'; check.textContent = '✓'; check.setAttribute('aria-hidden', 'true');
      option.append(swatches, label, check);
      option.addEventListener('click', () => select(theme.id));
      menu.append(option); return option;
    });
    const zoomRow = document.createElement('div'); zoomRow.className = 'theme-zoom-row';
    const zoomLabel = document.createElement('span'); zoomLabel.textContent = 'Zoom';
    const zoomValue = document.createElement('output'); zoomValue.id = 'theme-zoom-level';
    zoomValue.setAttribute('aria-label', 'Current zoom'); zoomValue.textContent = '100%';
    zoomRow.append(zoomLabel, zoomValue); menu.append(zoomRow);
    function render(value) {
      current = apply(value);
      options.forEach(option => {
        option.setAttribute('aria-checked', String(option.dataset.themeChoice === current));
        option.disabled = pending;
      });
      button.disabled = pending;
      button.setAttribute('aria-label', 'Appearance: ' + themes.find(theme => theme.id === current).label);
    }
    function close() { if (menu.matches(':popover-open')) menu.hidePopover(); }
    function position() {
      const rect = button.getBoundingClientRect(), width = menu.offsetWidth, height = menu.offsetHeight;
      const bounds = document.getElementById('app').getBoundingClientRect();
      menu.style.left = Math.max(bounds.left + 8, Math.min(bounds.right - width - 8, rect.right - width)) + 'px';
      menu.style.top = Math.max(8, rect.bottom + height + 14 <= innerHeight ? rect.bottom + 8 : rect.top - height - 8) + 'px';
    }
    async function select(value) {
      if (pending) return;
      const before = current, next = normalize(value);
      close();
      if (next === before) { button.focus(); return; }
      pending = true; render(next);
      try { await save(next); }
      catch (error) { render(before); onError('Could not save appearance. ' + error.message); }
      finally { pending = false; render(current); button.focus(); }
    }
    button.addEventListener('click', () => {
      if (pending) return;
      if (menu.matches(':popover-open')) close();
      else { menu.showPopover(); position(); options.find(option => option.dataset.themeChoice === current).focus(); }
    });
    menu.addEventListener('toggle', () => button.setAttribute('aria-expanded', String(menu.matches(':popover-open'))));
    menu.addEventListener('keydown', event => {
      const index = options.indexOf(document.activeElement);
      let next;
      if (event.key === 'ArrowDown') next = (index + 1) % options.length;
      if (event.key === 'ArrowUp') next = (index + options.length - 1) % options.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = options.length - 1;
      if (next !== undefined) { event.preventDefault(); options[next].focus(); }
      if (event.key === 'Escape') { event.preventDefault(); close(); button.focus(); }
    });
    root.addEventListener('resize', close);
    render(current);
    return { apply: render, close, get theme() { return current; } };
  }
  root.CueAppearance = { install };
})(window);
