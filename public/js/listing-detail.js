document.addEventListener('DOMContentLoaded', () => {
  const bookingForm = document.getElementById('koveBookingForm');
  if (bookingForm) {
    const listingId = bookingForm.dataset.listingId;
    const checkInInput = document.getElementById('bookingCheckIn');
    const checkOutInput = document.getElementById('bookingCheckOut');
    const guestsInput = document.getElementById('bookingGuests');
    const statusBox = document.getElementById('availabilityFeedback');
    const breakdownBox = document.getElementById('priceBreakdown');
    const submitBtn = document.getElementById('bookingSubmitBtn');

    const nightsLabel = document.getElementById('summaryNightsLabel');
    const subtotalEl = document.getElementById('summarySubtotal');
    const serviceFeeEl = document.getElementById('summaryServiceFee');
    const totalEl = document.getElementById('summaryTotal');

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

      if (!checkIn || !checkOut) {
        breakdownBox.classList.add('d-none');
        statusBox.classList.add('d-none');
        return;
      }

      try {
        const params = new URLSearchParams({ checkIn, checkOut, guests });
        const res = await fetch(`/listings/${listingId}/availability?${params.toString()}`, {
          headers: { Accept: 'application/json' },
        });
        const data = await res.json();

        statusBox.classList.remove('d-none', 'alert-success', 'alert-danger', 'alert-warning');
        if (data.available) {
          statusBox.classList.add('alert-success');
          statusBox.innerHTML = `<i class="bi bi-check-circle me-1"></i> Dates available for ${data.nights} night(s).`;
          nightsLabel.textContent = `${formatUSD(data.pricePerNight)} × ${data.nights} night(s)`;
          subtotalEl.textContent = formatUSD(data.subtotal);
          serviceFeeEl.textContent = formatUSD(data.serviceFee);
          totalEl.textContent = formatUSD(data.totalAmount);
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

