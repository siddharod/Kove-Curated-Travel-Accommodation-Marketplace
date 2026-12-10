(function () {
  try {
    var stored = localStorage.getItem('kove-theme');
    var serverTheme = document.documentElement.getAttribute('data-user-theme') || 'system';
    var mode = stored || serverTheme || 'system';
    if (mode !== 'light' && mode !== 'dark' && mode !== 'system') {
      mode = 'system';
    }
    var prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var resolved = mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.setAttribute('data-bs-theme', resolved);
    document.documentElement.setAttribute('data-theme-mode', mode);
  } catch (_e) {
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.setAttribute('data-bs-theme', 'light');
  }
})();

