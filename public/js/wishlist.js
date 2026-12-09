document.addEventListener('DOMContentLoaded', () => {
  const csrfMeta = document.querySelector('meta[name="csrf-token"]');
  const csrfToken = csrfMeta ? csrfMeta.getAttribute('content') : '';

  document.querySelectorAll('.js-wishlist-form').forEach((form) => {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const btn = form.querySelector('.kove-wishlist-btn, .js-wishlist-btn');
      if (!btn) return;

      btn.disabled = true;
      try {
        const response = await fetch(form.action, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({ _csrf: csrfToken }),
        });

        if (response.status === 401) {
          window.location.href = '/login';
          return;
        }

        if (!response.ok) {
          form.submit();
          return;
        }

        const data = await response.json();
        const icon = btn.querySelector('i');
        if (data.saved) {
          btn.classList.add('saved');
          btn.setAttribute('aria-label', 'Remove from wishlist');
          btn.setAttribute('aria-pressed', 'true');
          if (icon) {
            icon.className = 'bi bi-heart-fill';
          }
        } else {
          btn.classList.remove('saved');
          btn.setAttribute('aria-label', 'Save to wishlist');
          btn.setAttribute('aria-pressed', 'false');
          if (icon) {
            icon.className = 'bi bi-heart';
          }
        }

        const labelEl = btn.querySelector('.js-wishlist-label');
        if (labelEl) {
          labelEl.textContent = data.saved ? 'Saved' : 'Save';
        }
      } catch (_err) {
        form.submit();
      } finally {
        btn.disabled = false;
      }
    });
  });
});

