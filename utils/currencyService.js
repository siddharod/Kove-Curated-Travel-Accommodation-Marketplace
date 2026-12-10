const config = require('../config/env');
const { CURRENCIES } = require('./constants');

// Reference rates used only when live FX endpoint is unavailable or during isolated tests
const REFERENCE_RATES_FROM_USD = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 152,
  CAD: 1.38,
  AUD: 1.53,
  INR: 84.2,
};

let fxCache = {
  rates: { ...REFERENCE_RATES_FROM_USD },
  source: 'reference_cache',
  fetchedAt: null,
  expiresAt: 0,
};

async function getExchangeRates() {
  if (config.isTest) {
    return {
      rates: { ...REFERENCE_RATES_FROM_USD },
      source: 'test_reference',
      fetchedAt: new Date().toISOString(),
    };
  }

  const now = Date.now();
  if (fxCache.expiresAt > now && fxCache.fetchedAt) {
    return fxCache;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(config.fxApiUrl, { signal: controller.signal });
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json();
      if (data && data.rates) {
        const merged = { USD: 1 };
        for (const code of Object.keys(CURRENCIES)) {
          if (code === 'USD') continue;
          merged[code] = Number(data.rates[code]) || REFERENCE_RATES_FROM_USD[code];
        }
        fxCache = {
          rates: merged,
          source: 'live_frankfurter',
          fetchedAt: new Date().toISOString(),
          expiresAt: now + 6 * 60 * 60 * 1000,
        };
        return fxCache;
      }
    }
  } catch (_err) {
    // Fall back silently to cached reference rates when offline
  }

  fxCache = {
    ...fxCache,
    source: 'cached_reference',
    fetchedAt: fxCache.fetchedAt || new Date().toISOString(),
    expiresAt: now + 30 * 60 * 1000,
  };
  return fxCache;
}

function convertFromUSD(amountUSD, targetCurrency = 'USD', rates = REFERENCE_RATES_FROM_USD) {
  const code = CURRENCIES[targetCurrency] ? targetCurrency : 'USD';
  const rate = Number(rates[code]) || 1;
  return Number(amountUSD || 0) * rate;
}

function formatMoney(amountUSD, targetCurrency = 'USD', rates = REFERENCE_RATES_FROM_USD) {
  const meta = CURRENCIES[targetCurrency] || CURRENCIES.USD;
  const converted = convertFromUSD(amountUSD, meta.code, rates);
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: meta.code,
    maximumFractionDigits: meta.decimals,
  }).format(converted);
}

module.exports = {
  CURRENCIES,
  REFERENCE_RATES_FROM_USD,
  getExchangeRates,
  convertFromUSD,
  formatMoney,
};

