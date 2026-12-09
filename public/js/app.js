document.addEventListener('DOMContentLoaded', () => {
  // Bootstrap form validation + submit loading indicator
  document.querySelectorAll('.needs-validation').forEach((form) => {
    form.addEventListener('submit', (event) => {
      if (!form.checkValidity()) {
        event.preventDefault();
        event.stopPropagation();
        form.classList.add('was-validated');
        return;
      }
      form.classList.add('was-validated');
      const submitBtn = form.querySelector('[type="submit"]');
      if (submitBtn && !submitBtn.dataset.noLoading) {
        submitBtn.classList.add('btn-loading');
        if (submitBtn.dataset.loadingText) {
          submitBtn.dataset.originalText = submitBtn.innerHTML;
          submitBtn.innerHTML = `<span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>${submitBtn.dataset.loadingText}`;
        }
      }
    });
  });

  // Reusable confirmation modal for destructive actions (delete listing, cancel booking, delete review)
  const confirmModalEl = document.getElementById('koveConfirmModal');
  if (confirmModalEl && typeof bootstrap !== 'undefined') {
    const modal = new bootstrap.Modal(confirmModalEl);
    const titleEl = document.getElementById('koveConfirmTitle');
    const bodyEl = document.getElementById('koveConfirmBody');
    const acceptBtn = document.getElementById('koveConfirmSubmit');
    let pendingForm = null;

    document.querySelectorAll('[data-confirm-message]').forEach((trigger) => {
      trigger.addEventListener('click', (event) => {
        const form = trigger.closest('form');
        if (!form) return;
        event.preventDefault();
        pendingForm = form;
        titleEl.textContent = trigger.dataset.confirmTitle || 'Confirm action';
        bodyEl.textContent = trigger.dataset.confirmMessage;
        acceptBtn.textContent = trigger.dataset.confirmAction || 'Confirm';
        acceptBtn.className = `btn ${trigger.dataset.confirmBtnClass || 'btn-danger'}`;
        modal.show();
      });
    });

    if (acceptBtn) {
      acceptBtn.addEventListener('click', () => {
        if (pendingForm) {
          const formToSubmit = pendingForm;
          pendingForm = null;
          modal.hide();
          formToSubmit.submit();
        }
      });
    }
  }

  // Dev demo credential quick-fill buttons (only rendered in non-production)
  document.querySelectorAll('[data-demo-email]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const emailInput = document.getElementById('loginEmail');
      const passwordInput = document.getElementById('loginPassword');
      if (emailInput && passwordInput) {
        emailInput.value = btn.dataset.demoEmail;
        passwordInput.value = btn.dataset.demoPassword;
      }
    });
  });

  // Search date validation: ensure check-out min is after check-in
  document.querySelectorAll('form[data-date-range-form]').forEach((form) => {
    const checkInInput = form.querySelector('input[name="checkIn"]');
    const checkOutInput = form.querySelector('input[name="checkOut"]');
    if (!checkInInput || !checkOutInput) return;

    const syncMinCheckOut = () => {
      if (!checkInInput.value) return;
      const d = new Date(`${checkInInput.value}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1);
      const nextDay = d.toISOString().slice(0, 10);
      checkOutInput.min = nextDay;
      if (checkOutInput.value && checkOutInput.value <= checkInInput.value) {
        checkOutInput.value = nextDay;
      }
    };

    checkInInput.addEventListener('change', syncMinCheckOut);
    syncMinCheckOut();
  });
});

