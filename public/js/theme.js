document.addEventListener('DOMContentLoaded', () => {
  const html = document.documentElement;
  html.classList.add('theme-ready');

  const csrfMeta = document.querySelector('meta[name="csrf-token"]');
  const csrfToken = csrfMeta ? csrfMeta.getAttribute('content') : '';
  const iconEl = document.getElementById('koveThemeIcon');
  const labelEl = document.getElementById('koveThemeLabel');
  const mediaQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function resolveMode(mode) {
    if (mode === 'light' || mode === 'dark') return mode;
    return mediaQuery && mediaQuery.matches ? 'dark' : 'light';
  }

  function updateUI(mode, resolved) {
    if (iconEl) {
      iconEl.className =
        mode === 'system'
          ? 'bi bi-circle-half'
          : resolved === 'dark'
          ? 'bi bi-moon-stars'
          : 'bi bi-sun';
    }
    if (labelEl) {
      labelEl.textContent = mode === 'system' ? 'Auto' : resolved === 'dark' ? 'Dark' : 'Light';
    }
    document.querySelectorAll('[data-set-theme]').forEach((btn) => {
      const active = btn.dataset.setTheme === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function applyTheme(mode, persistRemote = false) {
    const safeMode = ['light', 'dark', 'system'].includes(mode) ? mode : 'system';
    const resolved = resolveMode(safeMode);

    html.setAttribute('data-theme', resolved);
    html.setAttribute('data-bs-theme', resolved);
    html.setAttribute('data-theme-mode', safeMode);

    try {
      localStorage.setItem('kove-theme', safeMode);
    } catch (_e) {
      // Ignore storage errors
    }

    updateUI(safeMode, resolved);
    window.dispatchEvent(
      new CustomEvent('kove:themechange', { detail: { mode: safeMode, resolved } })
    );

    if (persistRemote && csrfToken) {
      fetch('/preferences/theme', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ theme: safeMode, _csrf: csrfToken }),
      }).catch(() => {});
    }
  }

  const initialMode = html.getAttribute('data-theme-mode') || 'system';
  updateUI(initialMode, resolveMode(initialMode));

  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyTheme(btn.dataset.setTheme, true);
    });
  });

  if (mediaQuery) {
    mediaQuery.addEventListener('change', () => {
      const currentMode = html.getAttribute('data-theme-mode') || 'system';
      if (currentMode === 'system') {
        applyTheme('system', false);
      }
    });
  }
});

