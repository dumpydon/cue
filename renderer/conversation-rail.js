(function (root) {
  function install({ container, rail }) {
    const MAX_MARKS = 80;
    let groups = [], entries = [], frame = 0, active = -1, hovered = -1;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    function schedule() { if (!frame) frame = requestAnimationFrame(refresh); }
    const sizes = new ResizeObserver(schedule);
    sizes.observe(container); sizes.observe(rail.parentElement);
    function marks() {
      const next = [...container.querySelectorAll(':scope > .response-group')];
      if (next.length === groups.length && next.every((group, index) => groups[index] === group)) return;
      for (const group of groups) sizes.unobserve(group);
      groups = next; groups.forEach(group => sizes.observe(group));
      const count = Math.min(MAX_MARKS, groups.length);
      rail.style.setProperty('--rail-count', String(count));
      entries = Array.from({ length: count }, (_, index) => {
        const source = count === 1 ? 0 : Math.round(index * (groups.length - 1) / (count - 1));
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'conversation-mark';
        button.setAttribute('aria-label', 'Jump to message ' + (source + 1));
        button.tabIndex = -1;
        const bar = document.createElement('span'); bar.setAttribute('aria-hidden', 'true'); button.append(bar);
        button.addEventListener('click', () => jump(index));
        return { group: groups[source], source, button };
      });
      rail.replaceChildren(...entries.map(entry => entry.button)); active = -1; hovered = -1;
    }
    function paintHover(index) {
      hovered = index;
      entries.forEach((entry, position) => {
        const distance = index < 0 ? Infinity : Math.abs(index - position);
        entry.button.style.setProperty('--mark-width', (distance === 0 ? 27 : distance === 1 ? 21 : distance === 2 ? 15 : distance === 3 ? 10 : 7) + 'px');
      });
    }
    function refresh() {
      frame = 0; marks();
      rail.hidden = entries.length < 2 || container.scrollHeight <= container.clientHeight + 2;
      rail.parentElement.classList.toggle('has-conversation-rail', !rail.hidden);
      if (rail.hidden) return;
      const top = container.getBoundingClientRect().top;
      const view = Math.max(0, container.clientHeight * .22);
      let selected = 0, nearest = Infinity;
      entries.forEach((entry, index) => {
        const rect = entry.group.getBoundingClientRect();
        const distance = Math.abs(rect.top - top - view);
        if (distance < nearest) { nearest = distance; selected = index; }
      });
      if (container.scrollTop < 2) selected = 0;
      if (container.scrollHeight - container.scrollTop - container.clientHeight < 4) selected = entries.length - 1;
      if (selected !== active) {
        active = selected;
        entries.forEach((entry, index) => {
          entry.button.classList.toggle('current', index === active);
          if (index === active) entry.button.setAttribute('aria-current', 'location');
          else entry.button.removeAttribute('aria-current');
          entry.button.tabIndex = index === active ? 0 : -1;
        });
      }
    }
    function jump(index) {
      const entry = entries[index]; if (!entry) return;
      const top = entry.group.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
      container.scrollTo({ top: Math.max(0, top - 6), behavior: reducedMotion.matches ? 'instant' : 'smooth' });
      schedule();
    }
    rail.addEventListener('pointermove', event => {
      if (rail.hidden) return;
      const bounds = rail.getBoundingClientRect();
      const index = Math.max(0, Math.min(entries.length - 1, Math.floor((event.clientY - bounds.top) / bounds.height * entries.length)));
      if (index !== hovered) paintHover(index);
    });
    rail.addEventListener('pointerleave', () => paintHover(-1));
    rail.addEventListener('keydown', event => {
      const index = entries.findIndex(entry => entry.button === document.activeElement);
      let next;
      if (event.key === 'ArrowDown') next = Math.min(entries.length - 1, index + 1);
      if (event.key === 'ArrowUp') next = Math.max(0, index - 1);
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = entries.length - 1;
      if (next !== undefined && entries[next]) { event.preventDefault(); entries[next].button.focus(); jump(next); }
    });
    rail.addEventListener('wheel', event => { container.scrollTop += event.deltaY; event.preventDefault(); }, { passive: false });
    container.addEventListener('scroll', schedule, { passive: true });
    const mutations = new MutationObserver(changes => {
      if (changes.some(change => change.target === container)) schedule();
    });
    mutations.observe(container, { childList: true });
    schedule();
    return { refresh: schedule, destroy() { cancelAnimationFrame(frame); sizes.disconnect(); mutations.disconnect(); container.removeEventListener('scroll', schedule); rail.replaceChildren(); } };
  }
  root.CueConversationRail = { install };
})(window);
