document.addEventListener('DOMContentLoaded', () => {
  const dataEl = document.getElementById('hostAnalyticsInitialData');
  const revCanvas = document.getElementById('revenueTrendChart');
  const bookCanvas = document.getElementById('bookingTrendChart');
  if (!dataEl || !revCanvas || !bookCanvas || typeof Chart === 'undefined') return;

  let currentSeries = [];
  try {
    currentSeries = JSON.parse(dataEl.textContent || '[]');
  } catch (_e) {
    currentSeries = [];
  }

  let revChart = null;
  let bookChart = null;

  function getThemePalette() {
    const styles = getComputedStyle(document.documentElement);
    return {
      ink: styles.getPropertyValue('--kove-ink').trim() || '#18181b',
      muted: styles.getPropertyValue('--kove-ink-muted').trim() || '#71717a',
      border: styles.getPropertyValue('--kove-border').trim() || '#e4e4e0',
      accent: styles.getPropertyValue('--kove-accent').trim() || '#d94e34',
      pine: styles.getPropertyValue('--kove-pine').trim() || '#1e3a34',
    };
  }

  function renderCharts(series) {
    const p = getThemePalette();
    const labels = series.map((s) => s.label);
    const revenues = series.map((s) => s.revenue);
    const bookings = series.map((s) => s.bookings);

    if (revChart) revChart.destroy();
    if (bookChart) bookChart.destroy();

    revChart = new Chart(revCanvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Confirmed Revenue (USD)',
            data: revenues,
            backgroundColor: p.accent,
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: p.ink } } },
        scales: {
          x: { ticks: { color: p.muted }, grid: { color: p.border } },
          y: { ticks: { color: p.muted }, grid: { color: p.border }, beginAtZero: true },
        },
      },
    });

    bookChart = new Chart(bookCanvas, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Bookings',
            data: bookings,
            borderColor: p.pine,
            backgroundColor: p.pine,
            tension: 0.3,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: p.ink } } },
        scales: {
          x: { ticks: { color: p.muted }, grid: { color: p.border } },
          y: { ticks: { color: p.muted }, grid: { color: p.border }, beginAtZero: true },
        },
      },
    });
  }

  renderCharts(currentSeries);

  window.addEventListener('kove:themechange', () => {
    renderCharts(currentSeries);
  });
});

