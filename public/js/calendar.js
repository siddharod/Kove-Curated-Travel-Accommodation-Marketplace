document.addEventListener('DOMContentLoaded', () => {
  const calEl = document.getElementById('hostAvailabilityCalendar');
  if (!calEl) return;

  const listingId = calEl.dataset.listingId;
  const monthLabelEl = document.getElementById('calMonthLabel');
  const gridEl = document.getElementById('calDaysGrid');
  const prevBtn = document.getElementById('calPrevMonth');
  const nextBtn = document.getElementById('calNextMonth');
  const blockStartInput = document.getElementById('blockStartDate');
  const blockEndInput = document.getElementById('blockEndDate');
  const unblockStartInput = document.getElementById('unblockStartDate');
  const unblockEndInput = document.getElementById('unblockEndDate');

  const now = new Date();
  let currentYear = now.getUTCFullYear();
  let currentMonth = now.getUTCMonth() + 1;
  let selectionAnchor = null;

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function formatMonthKey(y, m) {
    return `${y}-${pad(m)}`;
  }

  function resolveNightPrice(data, dateKey) {
    const sp = (data.specialDateRates || []).find((r) => r.dateKey === dateKey);
    if (sp) return sp.nightlyPrice;
    const seas = (data.seasonalRates || []).find(
      (s) => dateKey >= s.startDate && dateKey <= s.endDate
    );
    return seas ? seas.nightlyPrice : data.basePrice;
  }

  async function renderMonth() {
    const monthKey = formatMonthKey(currentYear, currentMonth);
    const titleDate = new Date(Date.UTC(currentYear, currentMonth - 1, 1));
    monthLabelEl.textContent = titleDate.toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });

    gridEl.innerHTML = '<div class="text-center py-4 text-kove-muted small" style="grid-column: span 7;">Loading availability...</div>';

    try {
      const res = await fetch(`/listings/${listingId}/calendar/data?month=${monthKey}`, {
        headers: { Accept: 'application/json' },
      });
      const data = await res.json();

      const bookedSet = new Set(data.bookedDateKeys || []);
      const blockedMap = new Map((data.blockedDates || []).map((b) => [b.dateKey, b]));

      const firstDayWeekday = titleDate.getUTCDay();
      const daysInMonth = new Date(Date.UTC(currentYear, currentMonth, 0)).getUTCDate();

      gridEl.innerHTML = '';

      for (let i = 0; i < firstDayWeekday; i++) {
        const emptyCell = document.createElement('div');
        emptyCell.className = 'kove-cal-day cal-empty';
        gridEl.appendChild(emptyCell);
      }

      for (let day = 1; day <= daysInMonth; day++) {
        const dateKey = `${monthKey}-${pad(day)}`;
        const isBooked = bookedSet.has(dateKey);
        const blockInfo = blockedMap.get(dateKey);

        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'kove-cal-day text-start';
        if (isBooked) cell.classList.add('cal-booked');
        else if (blockInfo) cell.classList.add('cal-blocked');

        const price = resolveNightPrice(data, dateKey);
        const badgeText = isBooked
          ? 'Booked'
          : blockInfo
          ? blockInfo.reason.replace('_', ' ')
          : `$${price}`;

        cell.innerHTML = `
          <span class="fw-bold">${day}</span>
          <span class="text-truncate w-100" style="font-size: 0.7rem;">${badgeText}</span>
        `;

        cell.addEventListener('click', () => {
          if (!selectionAnchor) {
            selectionAnchor = dateKey;
            if (blockStartInput) blockStartInput.value = dateKey;
            if (blockEndInput) blockEndInput.value = dateKey;
            if (unblockStartInput) unblockStartInput.value = dateKey;
            if (unblockEndInput) unblockEndInput.value = dateKey;
          } else {
            const [s, e] = [selectionAnchor, dateKey].sort();
            if (blockStartInput) blockStartInput.value = s;
            if (blockEndInput) blockEndInput.value = e;
            if (unblockStartInput) unblockStartInput.value = s;
            if (unblockEndInput) unblockEndInput.value = e;
            selectionAnchor = null;
          }
          gridEl.querySelectorAll('.cal-selected').forEach((el) => el.classList.remove('cal-selected'));
          cell.classList.add('cal-selected');
        });

        gridEl.appendChild(cell);
      }
    } catch (_err) {
      gridEl.innerHTML = '<div class="text-danger small" style="grid-column: span 7;">Failed to load calendar data.</div>';
    }
  }

  prevBtn.addEventListener('click', () => {
    currentMonth -= 1;
    if (currentMonth < 1) {
      currentMonth = 12;
      currentYear -= 1;
    }
    renderMonth();
  });

  nextBtn.addEventListener('click', () => {
    currentMonth += 1;
    if (currentMonth > 12) {
      currentMonth = 1;
      currentYear += 1;
    }
    renderMonth();
  });

  renderMonth();
});

