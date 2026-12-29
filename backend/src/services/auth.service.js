import bcrypt from 'bcryptjs';
import Decimal from 'decimal.js';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import { pool } from '../config/db.js';
import { getCurrencyForCountry } from '../config/rates.js';
import { AppError } from '../middlewares/errorHandler.js';
import * as fxService from './fx.service.js';

const SALT_ROUNDS = 10;

function signToken(user) {
  return jwt.sign({ email: user.email }, env.jwt.secret, {
    subject: String(user.id),
    expiresIn: env.jwt.expiresIn,
  });
}

export function buildWalletId(name, userId) {
  const slug =
    String(name || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '') || 'user';
  return `${slug}${userId}@cgm`;
}

function formatUserWallet(row, inrMeta = null) {
  const wallet = {
    id: Number(row.wallet_id),
    walletId: row.user_wallet_id,
    currency: row.currency,
    balance: fxService.toMoneyString(row.balance),
    updatedAt: row.wallet_updated_at,
  };

  if (inrMeta) {
    wallet.inrEquivalent = inrMeta.inrEquivalent;
    wallet.fxRateToInr = inrMeta.fxRateToInr;
    wallet.rateSource = inrMeta.source;
  }

  return {
    user: {
      id: Number(row.user_id),
      walletId: row.user_wallet_id,
      name: row.name,
      email: row.email,
      country: row.country,
      hasPin: Boolean(row.pin_hash),
      createdAt: row.user_created_at,
    },
    wallet,
  };
}

async function register({ name, email, password, country = 'IN' }) {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedName = name.trim();
  const normalizedCountry = country.trim().toUpperCase();
  const walletCurrency = getCurrencyForCountry(normalizedCountry);
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [userResult] = await conn.execute(
      'INSERT INTO users (name, email, country, password_hash) VALUES (?, ?, ?, ?)',
      [normalizedName, normalizedEmail, normalizedCountry, passwordHash]
    );
    const userId = Number(userResult.insertId);
    const walletHandle = buildWalletId(normalizedName, userId);

    await conn.execute('UPDATE users SET wallet_id = ? WHERE id = ?', [
      walletHandle,
      userId,
    ]);

    const [walletResult] = await conn.execute(
      'INSERT INTO wallets (user_id, currency, balance) VALUES (?, ?, 0.0000)',
      [userId, walletCurrency]
    );
    const walletId = Number(walletResult.insertId);

    await conn.commit();

    const { fxRateToInr } = await fxService.getRateToInr(walletCurrency);
    const token = signToken({ id: userId, email: normalizedEmail });

    return {
      token,
      user: {
        id: userId,
        walletId: walletHandle,
        name: normalizedName,
        email: normalizedEmail,
        country: normalizedCountry,
        hasPin: false,
      },
      wallet: {
        id: walletId,
        walletId: walletHandle,
        currency: walletCurrency,
        balance: '0.0000',
        inrEquivalent: '0.0000',
        fxRateToInr,
      },
    };
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists.');
    }
    throw err;
  } finally {
    conn.release();
  }
}

async function login({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();

  const [rows] = await pool.execute(
    `SELECT
       u.id AS user_id,
       u.wallet_id AS user_wallet_id,
       u.name,
       u.email,
       u.country,
       u.password_hash,
       u.pin_hash,
       u.created_at AS user_created_at,
       w.id AS wallet_id,
       w.currency,
       w.balance,
       w.updated_at AS wallet_updated_at
     FROM users u
     INNER JOIN wallets w ON w.user_id = u.id
     WHERE u.email = ?
     LIMIT 1`,
    [normalizedEmail]
  );

  if (rows.length === 0) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const row = rows[0];
  const isMatch = await bcrypt.compare(password, row.password_hash);
  if (!isMatch) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const { fxRateToInr, source } = await fxService.getRateToInr(row.currency);
  const inrEquivalent = fxService.toMoneyString(
    new Decimal(row.balance).times(fxRateToInr)
  );
  const formatted = formatUserWallet(row, { inrEquivalent, fxRateToInr, source });
  const token = signToken({ id: row.user_id, email: row.email });

  return {
    token,
    ...formatted,
  };
}

async function getProfile(userId) {
  const [rows] = await pool.execute(
    `SELECT
       u.id AS user_id,
       u.wallet_id AS user_wallet_id,
       u.name,
       u.email,
       u.country,
       u.pin_hash,
       u.created_at AS user_created_at,
       w.id AS wallet_id,
       w.currency,
       w.balance,
       w.updated_at AS wallet_updated_at
     FROM users u
     INNER JOIN wallets w ON w.user_id = u.id
     WHERE u.id = ?
     LIMIT 1`,
    [userId]
  );

  if (rows.length === 0) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User account not found.');
  }

  const row = rows[0];
  const { fxRateToInr, source } = await fxService.getRateToInr(row.currency);
  const inrEquivalent = fxService.toMoneyString(new Decimal(row.balance).times(fxRateToInr));

  return formatUserWallet(row, { inrEquivalent, fxRateToInr, source });
}

async function setPin(userId, pin) {
  const [rows] = await pool.execute(
    'SELECT id, pin_hash FROM users WHERE id = ? LIMIT 1',
    [userId]
  );

  if (rows.length === 0) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User account not found.');
  }

  if (rows[0].pin_hash) {
    throw new AppError(409, 'PIN_ALREADY_SET', 'Transaction PIN is already set.');
  }

  const pinHash = await bcrypt.hash(pin, SALT_ROUNDS);
  await pool.execute('UPDATE users SET pin_hash = ? WHERE id = ?', [pinHash, userId]);

  return { hasPin: true };
}

export { register, login, getProfile, setPin };
