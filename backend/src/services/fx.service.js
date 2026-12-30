import Decimal from 'decimal.js';
import { SUPPORTED_CURRENCIES, BASE_RATES_TO_INR } from '../config/rates.js';
import { AppError } from '../middlewares/errorHandler.js';

Decimal.set({ precision: 36, rounding: Decimal.ROUND_HALF_UP });

const CONFIG_UPDATED_AT = new Date().toISOString();

function toMoneyString(value) {
  return new Decimal(value).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);
}

function toRateString(value) {
  return new Decimal(value).toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toFixed(6);
}

function normalizeCurrency(currency) {
  const code = String(currency || '').trim().toUpperCase();
  if (!SUPPORTED_CURRENCIES.includes(code)) {
    throw new AppError(
      400,
      'UNSUPPORTED_CURRENCY',
      `Unsupported currency '${currency}'. Supported currencies: ${SUPPORTED_CURRENCIES.join(', ')}.`
    );
  }
  return code;
}

function parsePositiveAmount(amount) {
  let d;
  try {
    d = new Decimal(String(amount));
  } catch {
    throw new AppError(400, 'INVALID_AMOUNT', 'Amount must be a valid decimal number.');
  }
  if (!d.isFinite() || d.lte(0)) {
    throw new AppError(400, 'INVALID_AMOUNT', 'Amount must be greater than zero.');
  }
  return d;
}

/**
 * Returns active INR-based rates (1 unit of currency in INR) from config/env.
 */
async function getRatesToInr() {
  return {
    baseCurrency: 'INR',
    rates: { ...BASE_RATES_TO_INR },
    source: 'config',
    updatedAt: CONFIG_UPDATED_AT,
  };
}

async function getRateToInr(currency) {
  const code = normalizeCurrency(currency);
  const { rates, source } = await getRatesToInr();
  return {
    currency: code,
    fxRateToInr: toRateString(rates[code]),
    source,
  };
}

async function toInrEquivalent(amount, currency) {
  const code = normalizeCurrency(currency);
  const amountDec = parsePositiveAmount(amount);
  const { rates, source } = await getRatesToInr();
  const rateDec = new Decimal(rates[code]);
  const inrDec = amountDec.times(rateDec);

  return {
    amount: toMoneyString(amountDec),
    currency: code,
    fxRateToInr: toRateString(rateDec),
    inrEquivalent: toMoneyString(inrDec),
    source,
  };
}

/**
 * Converts amount from `fromCurrency` to `toCurrency` via INR cross-rate.
 * Never trusts client-supplied FX rates.
 */
async function convertAmount(amount, fromCurrency, toCurrency) {
  const from = normalizeCurrency(fromCurrency);
  const to = normalizeCurrency(toCurrency);
  const amountDec = parsePositiveAmount(amount);
  const { rates, source } = await getRatesToInr();

  const fromRateDec = new Decimal(rates[from]);
  const toRateDec = new Decimal(rates[to]);
  const inrDec = amountDec.times(fromRateDec);

  const convertedDec = from === to ? amountDec : inrDec.div(toRateDec);
  const crossRateDec = from === to ? new Decimal(1) : fromRateDec.div(toRateDec);

  return {
    amount: toMoneyString(amountDec),
    fromCurrency: from,
    toCurrency: to,
    convertedAmount: toMoneyString(convertedDec),
    inrEquivalent: toMoneyString(inrDec),
    fromRateToInr: toRateString(fromRateDec),
    toRateToInr: toRateString(toRateDec),
    crossRate: toRateString(crossRateDec),
    source,
  };
}

export {
  SUPPORTED_CURRENCIES,
  normalizeCurrency,
  parsePositiveAmount,
  toMoneyString,
  toRateString,
  getRatesToInr,
  getRateToInr,
  toInrEquivalent,
  convertAmount,
};
