document.addEventListener('DOMContentLoaded', () => {
  const bookingForm = document.getElementById('koveBookingForm');
  if (bookingForm) {
    const listingId = bookingForm.dataset.listingId;
    const checkInInput = document.getElementById('bookingCheckIn');
    const checkOutInput = document.getElementById('bookingCheckOut');
    const guestsInput = document.getElementById('bookingGuests');
    const promoInput = document.getElementById('bookingPromoCode');
    const applyPromoBtn = document.getElementById('applyPromoBtn');
    const removePromoBtn = document.getElementById('removePromoBtn');
    const promoFeedback = document.getElementById('promoFeedback');

    const statusBox = document.getElementById('availabilityFeedback');
    const breakdownBox = document.getElementById('priceBreakdown');
    const submitBtn = document.getElementById('bookingSubmitBtn');

    const baseLabel = document.getElementById('summaryBaseLabel');
    const baseEl = document.getElementById('summaryBaseTotal');
    const weekendRow = document.getElementById('summaryWeekendRow');
    const weekendEl = document.getElementById('summaryWeekend');
    const seasonalRow = document.getElementById('summarySeasonalRow');
    const seasonalEl = document.getElementById('summarySeasonal');
    const serviceFeeEl = document.getElementById('summaryServiceFee');
    const taxesEl = document.getElementById('summaryTaxes');
    const promoRow = document.getElementById('summaryPromoRow');
    const promoCodeLabel = document.getElementById('summaryPromoCode');
    const promoEl = document.getElementById('summaryPromoDiscount');
    const totalEl = document.getElementById('summaryTotal');
    const convertedHintEl = document.getElementById('summaryConvertedHint');

    const formatUSD = (val) =>
      new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
      }).format(val);

    async function refreshAvailability() {
      const checkIn = checkInInput.value;
      const checkOut = checkOutInput.value;
      const guests = guestsInput.value || 1;
      const promoCode = promoInput ? promoInput.value.trim() : '';

      if (!checkIn || !checkOut) {
        breakdownBox.classList.add('d-none');
        statusBox.classList.add('d-none');
        return;
      }

      try {
        const params = new URLSearchParams({ checkIn, checkOut, guests });
        if (promoCode) params.set('promoCode', promoCode);

        const res = await fetch(`/listings/${listingId}/availability?${params.toString()}`, {
          headers: { Accept: 'application/json' },
        });
        const data = await res.json();

        statusBox.classList.remove('d-none', 'alert-success', 'alert-danger', 'alert-warning');
        if (data.available) {
          statusBox.classList.add('alert-success');
          statusBox.innerHTML = `<i class="bi bi-check-circle me-1"></i> Dates available for ${data.nights} night(s).`;

          baseLabel.textContent = `${formatUSD(data.pricePerNight)} × ${data.nights} night(s)`;
          baseEl.textContent = formatUSD(data.baseTotal);

          if (weekendRow) {
            weekendRow.classList.toggle('d-none', !data.weekendCharges);
            weekendEl.textContent = `+${formatUSD(data.weekendCharges || 0)}`;
          }
          if (seasonalRow) {
            seasonalRow.classList.toggle('d-none', !data.seasonalAdjustment);
            const sign = data.seasonalAdjustment >= 0 ? '+' : '-';
            seasonalEl.textContent = `${sign}${formatUSD(Math.abs(data.seasonalAdjustment || 0))}`;
          }

          serviceFeeEl.textContent = formatUSD(data.serviceFee);
          if (taxesEl) taxesEl.textContent = formatUSD(data.taxes || 0);

          if (promoRow && data.promoDiscount > 0) {
            promoRow.classList.remove('d-none');
            promoCodeLabel.textContent = data.promoCode;
            promoEl.textContent = `-${formatUSD(data.promoDiscount)}`;
            if (promoFeedback) {
              promoFeedback.textContent = data.promoMessage;
              promoFeedback.className = 'small text-success mt-1';
            }
            if (removePromoBtn) removePromoBtn.classList.remove('d-none');
          } else {
            if (promoRow) promoRow.classList.add('d-none');
            if (promoFeedback && !promoCode) promoFeedback.textContent = '';
            if (removePromoBtn) removePromoBtn.classList.add('d-none');
          }

          totalEl.textContent = `${formatUSD(data.totalAmount)} USD`;
          if (convertedHintEl) {
            if (data.displayCurrency && data.displayCurrency !== 'USD') {
              convertedHintEl.textContent = `≈ ${new Intl.NumberFormat('en-US', {
                style: 'currency',
                currency: data.displayCurrency,
                maximumFractionDigits: 0,
              }).format(data.convertedTotal)} ${data.displayCurrency} (settled in USD)`;
              convertedHintEl.classList.remove('d-none');
            } else {
              convertedHintEl.classList.add('d-none');
            }
          }

          breakdownBox.classList.remove('d-none');
          if (submitBtn) submitBtn.disabled = false;
        } else {
          statusBox.classList.add('alert-danger');
          statusBox.innerHTML = `<i class="bi bi-exclamation-circle me-1"></i> ${data.message || 'Selected dates are unavailable.'}`;
          breakdownBox.classList.add('d-none');
          if (submitBtn) submitBtn.disabled = true;
        }
      } catch (_err) {
        statusBox.classList.add('d-none');
      }
    }

    [checkInInput, checkOutInput, guestsInput].forEach((el) => {
      if (el) el.addEventListener('change', refreshAvailability);
    });

    if (applyPromoBtn) {
      applyPromoBtn.addEventListener('click', refreshAvailability);
    }
    if (removePromoBtn) {
      removePromoBtn.addEventListener('click', () => {
        if (promoInput) promoInput.value = '';
        if (promoFeedback) promoFeedback.textContent = '';
        removePromoBtn.classList.add('d-none');
        refreshAvailability();
      });
    }
  }

  // Edit review inline toggle
  document.querySelectorAll('.js-edit-review-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const reviewId = btn.dataset.reviewId;
      const form = document.getElementById(`edit-review-form-${reviewId}`);
      if (form) {
        form.classList.toggle('d-none');
      }
    });
  });
});
