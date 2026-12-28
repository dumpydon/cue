(() => {
  const popup = document.getElementById('service-notice');
  const label = document.getElementById('service-notice-message');
  const messages = {
    offline: 'No internet connection',
    invalidKey: 'API incorrect',
    missingKey: 'API key missing',
    balance: 'API balance is over',
    lowBalance: 'API balance is low',
    quota: 'API usage limit reached',
    billing: 'API payment required',
    access: 'API access denied',
    rate: 'API rate limit reached',
    endpoint: 'API model or endpoint unavailable',
    connection: 'Cannot reach the API',
    setup: 'Check API settings',
    timeout: 'API response timed out',
    unavailable: 'API request failed'
  };
  let current = null, expiry, fade;
  function dismiss() {
    clearTimeout(expiry);
    current = null;
    popup.classList.remove('visible');
    clearTimeout(fade);
    fade = setTimeout(() => popup.hidePopover(), 160);
  }
  function show(code) {
    if (!Object.hasOwn(messages, code)) return;
    if (!navigator.onLine && ['connection', 'unavailable', 'timeout'].includes(code)) code = 'offline';
    if (current === code) return;
    clearTimeout(expiry); clearTimeout(fade);
    current = code;
    popup.showPopover();
    label.textContent = messages[code];
    popup.classList.add('visible');
    expiry = setTimeout(dismiss, 7000);
  }
  popup.querySelector('button').addEventListener('click', dismiss);
  window.cue.on('service:notice', show);
  window.addEventListener('offline', () => show('offline'));
  window.addEventListener('online', () => { if (current === 'offline') dismiss(); });
  if (!navigator.onLine) show('offline');
})();
