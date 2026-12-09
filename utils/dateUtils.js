const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Parse a YYYY-MM-DD string or Date into UTC midnight.
 * Returns null if invalid.
 */
function parseUTCDate(value) {
  if (!value) return null;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  }

  const str = String(value).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (!match) {
    const parsed = new Date(str);
    if (Number.isNaN(parsed.getTime())) return null;
    return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
  }

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

function todayUTC() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function formatISODate(date) {
  const d = parseUTCDate(date);
  if (!d) return '';
  return d.toISOString().slice(0, 10);
}

function diffNights(checkIn, checkOut) {
  const start = parseUTCDate(checkIn);
  const end = parseUTCDate(checkOut);
  if (!start || !end) return 0;
  return Math.round((end.getTime() - start.getTime()) / MS_PER_DAY);
}

/**
 * Enumerates every occupied night key (YYYY-MM-DD) for [checkIn, checkOut).
 * Check-out day itself is NOT occupied so back-to-back stays are permitted.
 */
function enumerateNights(checkIn, checkOut) {
  const start = parseUTCDate(checkIn);
  const end = parseUTCDate(checkOut);
  if (!start || !end || end <= start) return [];

  const nights = [];
  for (let t = start.getTime(); t < end.getTime(); t += MS_PER_DAY) {
    nights.push(new Date(t).toISOString().slice(0, 10));
  }
  return nights;
}

function formatDateDisplay(date) {
  const d = parseUTCDate(date);
  if (!d) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatCurrency(amount) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);
}

module.exports = {
  MS_PER_DAY,
  parseUTCDate,
  todayUTC,
  formatISODate,
  diffNights,
  enumerateNights,
  formatDateDisplay,
  formatCurrency,
};

