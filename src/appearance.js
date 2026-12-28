(function (root, factory) {
  const model = factory();
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.CueAppearanceModel = model;
})(typeof window === 'object' ? window : globalThis, function () {
  const DEFAULT_THEME = 'codex-gray';
  const themes = Object.freeze([
    Object.freeze({ id: 'original', label: 'Cue Original' }),
    Object.freeze({ id: 'codex-gray', label: 'Codex Light Dark' }),
    Object.freeze({ id: 'codex-dark', label: 'Codex Dark' }),
    Object.freeze({ id: 'codex-light', label: 'Codex Light' }),
    Object.freeze({ id: 'codex-very-light-gray', label: 'Very Light Gray' }),
    Object.freeze({ id: 'codex-very-light-gray-pink', label: 'Very Light Gray and Pink' })
  ]);
  const normalize = value => themes.some(theme => theme.id === value) ? value : DEFAULT_THEME;
  return { themes, normalize, DEFAULT_THEME };
});
