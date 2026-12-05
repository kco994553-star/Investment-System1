// Public reader states. The caller places the returned label beside the signal.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).sourceFreshness = api;
})(globalThis, function () {
  function label(document, state) {
    if (state !== 'STALE') return null;
    const element = document.createElement('span');
    element.className = 'sc-badge';
    element.dataset.sourceFreshness = 'STALE';
    element.textContent = '갱신 지연';
    return element;
  }
  return Object.freeze({ label });
});
