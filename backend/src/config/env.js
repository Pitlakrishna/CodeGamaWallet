import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import Decimal from 'decimal.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function toInt(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function toBool(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  return String(value).toLowerCase() === 'true';
}

function toPositiveDecimalString(value, fallback) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }
  try {
    const d = new Decimal(String(value).trim());
    if (!d.isFinite() || d.lte(0)) return fallback;
    return d.toString();
  } catch {
    return fallback;
  }
}

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret =
  process.env.JWT_SECRET ||
  (nodeEnv === 'production' ? '' : 'dev-only-jwt-secret-change-in-production');

if (!jwtSecret) {
  throw new Error('JWT_SECRET environment variable must be set in production.');
}

const supportedCurrencies = ['INR', 'USD', 'EUR', 'GBP'];
const rawDefaultCurrency = (process.env.DEFAULT_CURRENCY || 'INR').toUpperCase();
const defaultCurrency = supportedCurrencies.includes(rawDefaultCurrency)
  ? rawDefaultCurrency
  : 'INR';

const fxRatesToInr = {
  INR: '1.000000',
  USD: toPositiveDecimalString(process.env.FX_RATE_USD_TO_INR, '84.000000'),
  EUR: toPositiveDecimalString(process.env.FX_RATE_EUR_TO_INR, '91.000000'),
  GBP: toPositiveDecimalString(process.env.FX_RATE_GBP_TO_INR, '106.500000'),
};

const dailyLimitUsdEquivalent = toPositiveDecimalString(
  process.env.DAILY_LIMIT_USD_EQUIVALENT,
  '10000'
);

const dailyLimitInr =
  process.env.DAILY_LIMIT_INR && String(process.env.DAILY_LIMIT_INR).trim() !== ''
    ? toPositiveDecimalString(
        process.env.DAILY_LIMIT_INR,
        new Decimal(dailyLimitUsdEquivalent).times(fxRatesToInr.USD).toFixed(4)
      )
    : new Decimal(dailyLimitUsdEquivalent).times(fxRatesToInr.USD).toFixed(4);

const env = Object.freeze({
  port: toInt(process.env.PORT, 5000),
  nodeEnv,
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  db: Object.freeze({
    host: process.env.DB_HOST || '127.0.0.1',
    port: toInt(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'codegama_wallet',
    connectionLimit: toInt(process.env.DB_CONNECTION_LIMIT, 10),
  }),
  jwt: Object.freeze({
    secret: jwtSecret,
    expiresIn: process.env.JWT_EXPIRES_IN || '24h',
  }),
  currency: Object.freeze({
    default: defaultCurrency,
    supported: Object.freeze(supportedCurrencies),
  }),
  fx: Object.freeze({
    ratesToInr: Object.freeze(fxRatesToInr),
    externalFallbackEnabled: toBool(process.env.FX_EXTERNAL_FALLBACK_ENABLED, false),
    apiUrl: process.env.FX_API_URL || 'https://open.er-api.com/v6/latest/INR',
    cacheTtlMs: toInt(process.env.FX_CACHE_TTL_MS, 300000),
    timeoutMs: toInt(process.env.FX_TIMEOUT_MS, 4000),
  }),
  fraud: Object.freeze({
    dailyLimitUsdEquivalent,
    dailyLimitInr,
    highValueThresholdInr: toPositiveDecimalString(
      process.env.FRAUD_HIGH_VALUE_THRESHOLD_INR,
      '50000.0000'
    ),
    burstMaxCount: toInt(process.env.FRAUD_BURST_MAX_COUNT, 3),
    burstWindowMinutes: toInt(process.env.FRAUD_BURST_WINDOW_MINUTES, 5),
  }),
  rateLimit: Object.freeze({
    generalWindowMs: toInt(process.env.RATE_LIMIT_GENERAL_WINDOW_MS, 15 * 60 * 1000),
    generalMax: toInt(process.env.RATE_LIMIT_GENERAL_MAX, 100),
    txWindowMs: toInt(process.env.RATE_LIMIT_TX_WINDOW_MS, 60 * 1000),
    txMax: toInt(process.env.RATE_LIMIT_TX_MAX, 10),
  }),
});

export default env;
