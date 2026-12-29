import Decimal from 'decimal.js';
import env from '../config/env.js';
import { pool } from '../config/db.js';
import { toMoneyString } from './fx.service.js';

/**
 * Evaluates rolling 24h outbound INR limit and 5-minute high-value burst activity.
 * Must be called INSIDE an active DB transaction after locking the sender wallet row.
 */
async function evaluateOutboundRisk(conn, { walletId, inrEquivalent }) {
  const incomingInr = new Decimal(inrEquivalent);
  const dailyLimit = new Decimal(env.fraud.dailyLimitInr);
  const highValueThreshold = new Decimal(env.fraud.highValueThresholdInr);
  const burstMaxCount = env.fraud.burstMaxCount;
  const burstWindowMinutes = env.fraud.burstWindowMinutes;

  // 1. Rolling 24-hour outbound INR total (completed withdrawals + outgoing transfers)
  const [dailyRows] = await conn.execute(
    `SELECT COALESCE(SUM(inr_equivalent), 0) AS total_24h_inr
     FROM transactions
     WHERE wallet_id = ?
       AND tx_type IN ('WITHDRAWAL', 'TRANSFER_OUT')
       AND status = 'COMPLETED'
       AND created_at >= (NOW() - INTERVAL 24 HOUR)`,
    [walletId]
  );

  const used24h = new Decimal(dailyRows[0]?.total_24h_inr || '0');
  const projected24h = used24h.plus(incomingInr);

  if (projected24h.gt(dailyLimit)) {
    const remaining = Decimal.max(0, dailyLimit.minus(used24h));
    return {
      allowed: false,
      statusCode: 400,
      code: 'DAILY_LIMIT_EXCEEDED',
      message: `Daily outbound limit of INR ${toMoneyString(dailyLimit)} exceeded. Remaining 24h limit: INR ${toMoneyString(remaining)}.`,
      details: {
        dailyLimitInr: toMoneyString(dailyLimit),
        dailyLimitUsdEquivalent: env.fraud.dailyLimitUsdEquivalent,
        usedLast24hInr: toMoneyString(used24h),
        attemptedInr: toMoneyString(incomingInr),
        remainingInr: toMoneyString(remaining),
      },
    };
  }

  // 2. Burst detection: 3+ high-value outbound transactions within 5 minutes
  let recentHighValueCount = 0;
  if (incomingInr.gte(highValueThreshold)) {
    const [burstRows] = await conn.execute(
      `SELECT COUNT(*) AS high_value_count
       FROM transactions
       WHERE wallet_id = ?
         AND tx_type IN ('WITHDRAWAL', 'TRANSFER_OUT')
         AND status = 'COMPLETED'
         AND inr_equivalent >= ?
         AND created_at >= (NOW() - INTERVAL ? MINUTE)`,
      [walletId, toMoneyString(highValueThreshold), burstWindowMinutes]
    );

    recentHighValueCount = Number(burstRows[0]?.high_value_count || 0);

    if (recentHighValueCount + 1 >= burstMaxCount) {
      return {
        allowed: false,
        statusCode: 409,
        code: 'FRAUD_BURST_DETECTED',
        message: `Suspicious burst activity detected: ${burstMaxCount} or more high-value outbound transactions (>= INR ${toMoneyString(highValueThreshold)}) within ${burstWindowMinutes} minutes.`,
        details: {
          highValueThresholdInr: toMoneyString(highValueThreshold),
          burstMaxCount,
          burstWindowMinutes,
          recentHighValueCount,
          attemptedInr: toMoneyString(incomingInr),
        },
      };
    }
  }

  return {
    allowed: true,
    dailyLimitInr: toMoneyString(dailyLimit),
    usedLast24hInr: toMoneyString(used24h),
    projected24hInr: toMoneyString(projected24h),
    remainingInr: toMoneyString(Decimal.max(0, dailyLimit.minus(projected24h))),
    recentHighValueCount,
    highValueThresholdInr: toMoneyString(highValueThreshold),
    burstMaxCount,
    burstWindowMinutes,
  };
}

/**
 * Persists a FLAGGED (or FAILED) audit entry using the pool OUTSIDE the rolled-back transaction
 * so wallet balances stay untouched while the fraud attempt remains auditable.
 */
async function recordFlaggedAudit({
  walletId,
  counterpartyWalletId = null,
  txType,
  amount,
  currency,
  inrEquivalent,
  fxRateToInr,
  referenceKey = null,
  note = null,
  status = 'FLAGGED',
}) {
  try {
    const truncatedNote = note ? String(note).slice(0, 255) : null;
    await pool.execute(
      `INSERT INTO transactions
         (wallet_id, counterparty_wallet_id, tx_type, amount, currency, inr_equivalent, fx_rate_to_inr, reference_key, status, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        walletId,
        counterpartyWalletId,
        txType,
        amount,
        currency,
        inrEquivalent,
        fxRateToInr,
        referenceKey,
        status,
        truncatedNote,
      ]
    );
  } catch (err) {
    console.error('[AUDIT] Failed to record flagged transaction audit entry:', err.message);
  }
}

export { evaluateOutboundRisk, recordFlaggedAudit };
