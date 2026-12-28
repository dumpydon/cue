(function (root) {
  const MAX_POSITIONS = 64;

  function create(container) {
    const positions = new Map();
    const groups = container.getElementsByClassName('response-group');
    const visible = () => container.clientHeight > 0 && container.clientWidth > 0;
    const needsEarlier = (id, offset) => positions.get(id)?.index < offset;
    let waitingForLayout = false;

    function remember(id, offset, follow) {
      if (!id || waitingForLayout || !visible()) return;
      const top = container.scrollTop;
      // A page we haven't loaded yet is represented by the earlier button.
      // Its programmatic scroll to zero must not replace the real anchor.
      if (top === 0 && needsEarlier(id, offset)) return;
      positions.delete(id);
      if (follow) return; // First visits and readers at the end both follow latest.

      // The feed and its groups share the positioned #answer-feed. Layout
      // coordinates ignore the panel's reveal transform. Search only on scroll
      // away from the end or on departure, never during token rendering.
      const y = top + container.offsetTop;
      let low = 0, high = groups.length;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        const group = groups[mid];
        if (group.offsetTop + group.offsetHeight <= y) low = mid + 1;
        else high = mid;
      }
      const group = groups[low];
      if (!group?.dataset.exchangeId) return;
      positions.set(id, { exchangeId: group.dataset.exchangeId, index: offset + low, inset: y - group.offsetTop, top });
      if (positions.size > MAX_POSITIONS) positions.delete(positions.keys().next().value);
    }

    function restore(id, offset) {
      // On return from a recording, a scroll event can precede the first
      // measurable resize. Keep the last visible position until then.
      waitingForLayout = !visible();
      if (!id || waitingForLayout) return;
      const saved = positions.get(id);
      if (!saved) { container.scrollTop = container.scrollHeight; return; }
      if (saved.index < offset) { container.scrollTop = 0; return; }
      const group = groups[saved.index - offset];
      if (group?.dataset.exchangeId !== saved.exchangeId) { container.scrollTop = saved.top; return; }
      // If reflow removed the saved line, show the last screen of that exchange.
      const height = group.offsetHeight;
      const inset = saved.inset < height ? saved.inset : Math.max(0, height - container.clientHeight);
      container.scrollTop = group.offsetTop - container.offsetTop + inset;
    }

    return { remember, restore, needsEarlier };
  }

  if (typeof module === 'object' && module.exports) module.exports = { create };
  else root.CueChatReadingPosition = { create };
})(typeof window === 'object' ? window : globalThis);
