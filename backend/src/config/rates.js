import env from './env.js';

export const SUPPORTED_CURRENCIES = env.currency.supported;
export const DEFAULT_CURRENCY = env.currency.default;

/**
 * INR-based exchange rates.
 * Each entry represents the value of 1 unit of the given currency in INR.
 * Example: USD: "84.000000" means 1 USD = 84.000000 INR.
 */
export const BASE_RATES_TO_INR = Object.freeze({
  INR: '1.000000',
  USD: env.fx.ratesToInr.USD,
  EUR: env.fx.ratesToInr.EUR,
  GBP: env.fx.ratesToInr.GBP,
});

export const COUNTRY_TO_CURRENCY = Object.freeze({
  IN: 'INR',
  US: 'USD',
  GB: 'GBP',
  UK: 'GBP',
  EU: 'EUR',
  DE: 'EUR',
  FR: 'EUR',
  IT: 'EUR',
  ES: 'EUR',
  NL: 'EUR',
  IE: 'EUR',
});

export function getCurrencyForCountry(countryCode) {
  if (!countryCode) return DEFAULT_CURRENCY;
  return COUNTRY_TO_CURRENCY[String(countryCode).trim().toUpperCase()] || DEFAULT_CURRENCY;
}
