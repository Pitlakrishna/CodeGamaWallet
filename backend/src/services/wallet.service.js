import Decimal from 'decimal.js';
import env from '../config/env.js';
import { pool } from '../config/db.js';
import { AppError } from '../middlewares/errorHandler.js';
import * as fxService from './fx.service.js';

async function getBalance(userId) {
  const [rows] = await pool.execute(
    `SELECT w.id, w.user_id, w.currency, w.balance, w.updated_at, u.wallet_id AS user_wallet_id
     FROM wallets w
     INNER JOIN users u ON u.id = w.user_id
     WHERE w.user_id = ?
     LIMIT 1`,
    [userId]
  );

  if (rows.length === 0) {
    throw new AppError(404, 'WALLET_NOT_FOUND', 'Wallet not found for this user.');
  }

  const wallet = rows[0];
  const balanceStr = fxService.toMoneyString(wallet.balance);
  const { fxRateToInr, source } = await fxService.getRateToInr(wallet.currency);
  const inrEquivalent = fxService.toMoneyString(new Decimal(balanceStr).times(fxRateToInr));

  return {
    id: Number(wallet.id),
    walletId: wallet.user_wallet_id,
    currency: wallet.currency,
    balance: balanceStr,
    inrEquivalent,
    fxRateToInr,
    rateSource: source,
    updatedAt: wallet.updated_at,
  };
}

async function getLimits(userId) {
  const [walletRows] = await pool.execute(
    'SELECT id, currency FROM wallets WHERE user_id = ? LIMIT 1',
    [userId]
  );

  if (walletRows.length === 0) {
    throw new AppError(404, 'WALLET_NOT_FOUND', 'Wallet not found for this user.');
  }

  const walletId = Number(walletRows[0].id);
  const [dailyRows] = await pool.execute(
    `SELECT COALESCE(SUM(inr_equivalent), 0) AS total_24h_inr
     FROM transactions
     WHERE wallet_id = ?
       AND tx_type IN ('WITHDRAWAL', 'TRANSFER_OUT')
       AND status = 'COMPLETED'
       AND created_at >= (NOW() - INTERVAL 24 HOUR)`,
    [walletId]
  );

  const dailyLimit = new Decimal(env.fraud.dailyLimitInr);
  const used24h = new Decimal(dailyRows[0]?.total_24h_inr || '0');
  const remaining = Decimal.max(0, dailyLimit.minus(used24h));

  return {
    walletId,
    currency: 'INR',
    dailyLimitInr: fxService.toMoneyString(dailyLimit),
    dailyLimitUsdEquivalent: env.fraud.dailyLimitUsdEquivalent,
    usedLast24hInr: fxService.toMoneyString(used24h),
    remainingInr: fxService.toMoneyString(remaining),
    highValueThresholdInr: fxService.toMoneyString(env.fraud.highValueThresholdInr),
    burstMaxCount: env.fraud.burstMaxCount,
    burstWindowMinutes: env.fraud.burstWindowMinutes,
    windowHours: 24,
  };
}

/**
 * Atomically converts a user's wallet balance to targetCurrency via INR cross-rate
 * under a SELECT ... FOR UPDATE row lock.
 */
async function switchCurrency(userId, targetCurrency) {
  const nextCurrency = fxService.normalizeCurrency(targetCurrency);
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [rows] = await conn.execute(
      `SELECT id, user_id, currency, balance, updated_at
       FROM wallets
       WHERE user_id = ?
       FOR UPDATE`,
      [userId]
    );

    if (rows.length === 0) {
      throw new AppError(404, 'WALLET_NOT_FOUND', 'Wallet not found for this user.');
    }

    const wallet = rows[0];
    const previousCurrency = wallet.currency;
    const previousBalance = fxService.toMoneyString(wallet.balance);

    if (previousCurrency === nextCurrency) {
      await conn.commit();
      const { fxRateToInr, source } = await fxService.getRateToInr(nextCurrency);
      const inrEquivalent = fxService.toMoneyString(
        new Decimal(previousBalance).times(fxRateToInr)
      );
      return {
        walletId: Number(wallet.id),
        converted: false,
        previousCurrency,
        previousBalance,
        currency: nextCurrency,
        balance: previousBalance,
        inrEquivalent,
        fxRateToInr,
        crossRate: '1.000000',
        rateSource: source,
      };
    }

    const isZero = new Decimal(previousBalance).eq(0);
    let newBalance;
    let inrEquivalent;
    let crossRate;
    let fxRateToInr;
    let rateSource;

    if (isZero) {
      const rateMeta = await fxService.getRatesToInr();
      const fromRate = new Decimal(rateMeta.rates[previousCurrency]);
      const toRate = new Decimal(rateMeta.rates[nextCurrency]);
      newBalance = '0.0000';
      inrEquivalent = '0.0000';
      crossRate = fxService.toRateString(fromRate.div(toRate));
      fxRateToInr = fxService.toRateString(toRate);
      rateSource = rateMeta.source;
    } else {
      const conversion = await fxService.convertAmount(
        previousBalance,
        previousCurrency,
        nextCurrency
      );
      newBalance = conversion.convertedAmount;
      inrEquivalent = conversion.inrEquivalent;
      crossRate = conversion.crossRate;
      fxRateToInr = conversion.toRateToInr;
      rateSource = conversion.source;
    }

    await conn.execute(
      'UPDATE wallets SET currency = ?, balance = ? WHERE id = ?',
      [nextCurrency, newBalance, wallet.id]
    );

    await conn.commit();

    return {
      walletId: Number(wallet.id),
      converted: true,
      previousCurrency,
      previousBalance,
      currency: nextCurrency,
      balance: newBalance,
      inrEquivalent,
      fxRateToInr,
      crossRate,
      rateSource,
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export { getBalance, getLimits, switchCurrency };
