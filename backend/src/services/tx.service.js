import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import Decimal from 'decimal.js';
import { pool } from '../config/db.js';
import { AppError } from '../middlewares/errorHandler.js';
import * as fxService from './fx.service.js';
import * as fraudService from './fraud.service.js';

const CREDIT_TYPES = new Set(['DEPOSIT', 'TRANSFER_IN']);

async function verifyTransactionPin(userId, pin) {
  const [rows] = await pool.execute(
    'SELECT pin_hash FROM users WHERE id = ? LIMIT 1',
    [userId]
  );

  if (rows.length === 0) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User account not found.');
  }

  if (!rows[0].pin_hash) {
    throw new AppError(
      403,
      'PIN_NOT_SET',
      'Please set your 6-digit transaction PIN before making transactions.'
    );
  }

  const isValid = await bcrypt.compare(String(pin || ''), rows[0].pin_hash);
  if (!isValid) {
    throw new AppError(403, 'INVALID_PIN', 'Incorrect 6-digit transaction PIN.');
  }
}

async function findExistingTx(conn, walletId, txType, referenceKey) {
  if (!referenceKey) return null;
  const [rows] = await conn.execute(
    `SELECT id, tx_type, amount, currency, inr_equivalent, fx_rate_to_inr, reference_key, status, note, created_at
     FROM transactions
     WHERE wallet_id = ? AND tx_type = ? AND reference_key = ?
     LIMIT 1`,
    [walletId, txType, referenceKey]
  );
  return rows[0] || null;
}

async function deposit({ userId, amount, pin, note = null, idempotencyKey = null }) {
  await verifyTransactionPin(userId, pin);
  const amountDec = fxService.parsePositiveAmount(amount);
  const amountStr = fxService.toMoneyString(amountDec);
  const referenceKey = idempotencyKey || crypto.randomUUID();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [walletRows] = await conn.execute(
      `SELECT id, user_id, currency, balance
       FROM wallets
       WHERE user_id = ?
       FOR UPDATE`,
      [userId]
    );

    if (walletRows.length === 0) {
      throw new AppError(404, 'WALLET_NOT_FOUND', 'Wallet not found.');
    }

    const wallet = walletRows[0];
    const existing = await findExistingTx(conn, wallet.id, 'DEPOSIT', idempotencyKey);
    if (existing) {
      await conn.commit();
      return {
        idempotentReplay: true,
        transaction: {
          id: Number(existing.id),
          txType: existing.tx_type,
          direction: 'CREDIT',
          amount: fxService.toMoneyString(existing.amount),
          currency: existing.currency,
          inrEquivalent: fxService.toMoneyString(existing.inr_equivalent),
          fxRateToInr: fxService.toRateString(existing.fx_rate_to_inr),
          rateSource: 'config',
          referenceKey: existing.reference_key,
          status: existing.status,
          note: existing.note,
        },
        wallet: {
          id: Number(wallet.id),
          currency: wallet.currency,
          balance: fxService.toMoneyString(wallet.balance),
        },
      };
    }

    const currentBalance = new Decimal(wallet.balance);
    const newBalanceStr = fxService.toMoneyString(currentBalance.plus(amountDec));

    const fxMeta = await fxService.toInrEquivalent(amountStr, wallet.currency);

    await conn.execute('UPDATE wallets SET balance = ? WHERE id = ?', [
      newBalanceStr,
      wallet.id,
    ]);

    const [txResult] = await conn.execute(
      `INSERT INTO transactions
         (wallet_id, counterparty_wallet_id, tx_type, amount, currency, inr_equivalent, fx_rate_to_inr, reference_key, status, note)
       VALUES (?, NULL, 'DEPOSIT', ?, ?, ?, ?, ?, 'COMPLETED', ?)`,
      [
        wallet.id,
        amountStr,
        wallet.currency,
        fxMeta.inrEquivalent,
        fxMeta.fxRateToInr,
        referenceKey,
        note ? String(note).trim().slice(0, 255) : null,
      ]
    );

    await conn.commit();

    return {
      transaction: {
        id: Number(txResult.insertId),
        txType: 'DEPOSIT',
        direction: 'CREDIT',
        amount: amountStr,
        currency: wallet.currency,
        inrEquivalent: fxMeta.inrEquivalent,
        fxRateToInr: fxMeta.fxRateToInr,
        rateSource: fxMeta.source,
        referenceKey,
        status: 'COMPLETED',
        note: note ? String(note).trim().slice(0, 255) : null,
      },
      wallet: {
        id: Number(wallet.id),
        currency: wallet.currency,
        balance: newBalanceStr,
      },
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function withdraw({ userId, amount, pin, note = null, idempotencyKey = null }) {
  await verifyTransactionPin(userId, pin);
  const amountDec = fxService.parsePositiveAmount(amount);
  const amountStr = fxService.toMoneyString(amountDec);
  const referenceKey = idempotencyKey || crypto.randomUUID();
  const cleanNote = note ? String(note).trim().slice(0, 255) : null;
  const conn = await pool.getConnection();

  let fraudAuditPayload = null;

  try {
    await conn.beginTransaction();

    const [walletRows] = await conn.execute(
      `SELECT id, user_id, currency, balance
       FROM wallets
       WHERE user_id = ?
       FOR UPDATE`,
      [userId]
    );

    if (walletRows.length === 0) {
      throw new AppError(404, 'WALLET_NOT_FOUND', 'Wallet not found.');
    }

    const wallet = walletRows[0];
    const existing = await findExistingTx(conn, wallet.id, 'WITHDRAWAL', idempotencyKey);
    if (existing && existing.status === 'COMPLETED') {
      await conn.commit();
      return {
        idempotentReplay: true,
        transaction: {
          id: Number(existing.id),
          txType: existing.tx_type,
          direction: 'DEBIT',
          amount: fxService.toMoneyString(existing.amount),
          currency: existing.currency,
          inrEquivalent: fxService.toMoneyString(existing.inr_equivalent),
          fxRateToInr: fxService.toRateString(existing.fx_rate_to_inr),
          rateSource: 'config',
          referenceKey: existing.reference_key,
          status: existing.status,
          note: existing.note,
        },
        wallet: {
          id: Number(wallet.id),
          currency: wallet.currency,
          balance: fxService.toMoneyString(wallet.balance),
        },
      };
    }

    const currentBalance = new Decimal(wallet.balance);

    if (currentBalance.lt(amountDec)) {
      throw new AppError(
        400,
        'INSUFFICIENT_FUNDS',
        `Insufficient balance. Available: ${wallet.currency} ${fxService.toMoneyString(currentBalance)}, requested: ${wallet.currency} ${amountStr}.`,
        {
          currency: wallet.currency,
          available: fxService.toMoneyString(currentBalance),
          requested: amountStr,
        }
      );
    }

    const fxMeta = await fxService.toInrEquivalent(amountStr, wallet.currency);
    const risk = await fraudService.evaluateOutboundRisk(conn, {
      walletId: wallet.id,
      inrEquivalent: fxMeta.inrEquivalent,
    });

    if (!risk.allowed) {
      fraudAuditPayload = {
        walletId: wallet.id,
        counterpartyWalletId: null,
        txType: 'WITHDRAWAL',
        amount: amountStr,
        currency: wallet.currency,
        inrEquivalent: fxMeta.inrEquivalent,
        fxRateToInr: fxMeta.fxRateToInr,
        referenceKey,
        status: 'FAILED',
        note: `[${risk.code}] ${cleanNote || risk.message}`.slice(0, 255),
      };
      throw new AppError(risk.statusCode, risk.code, risk.message, risk.details);
    }

    const newBalanceStr = fxService.toMoneyString(currentBalance.minus(amountDec));

    await conn.execute('UPDATE wallets SET balance = ? WHERE id = ?', [
      newBalanceStr,
      wallet.id,
    ]);

    const [txResult] = await conn.execute(
      `INSERT INTO transactions
         (wallet_id, counterparty_wallet_id, tx_type, amount, currency, inr_equivalent, fx_rate_to_inr, reference_key, status, note)
       VALUES (?, NULL, 'WITHDRAWAL', ?, ?, ?, ?, ?, 'COMPLETED', ?)`,
      [
        wallet.id,
        amountStr,
        wallet.currency,
        fxMeta.inrEquivalent,
        fxMeta.fxRateToInr,
        referenceKey,
        cleanNote,
      ]
    );

    await conn.commit();

    return {
      transaction: {
        id: Number(txResult.insertId),
        txType: 'WITHDRAWAL',
        direction: 'DEBIT',
        amount: amountStr,
        currency: wallet.currency,
        inrEquivalent: fxMeta.inrEquivalent,
        fxRateToInr: fxMeta.fxRateToInr,
        rateSource: fxMeta.source,
        referenceKey,
        status: 'COMPLETED',
        note: cleanNote,
      },
      wallet: {
        id: Number(wallet.id),
        currency: wallet.currency,
        balance: newBalanceStr,
      },
      limits: {
        dailyLimitInr: risk.dailyLimitInr,
        usedLast24hInr: risk.projected24hInr,
        remainingInr: risk.remainingInr,
      },
    };
  } catch (err) {
    await conn.rollback();
    if (fraudAuditPayload) {
      await fraudService.recordFlaggedAudit(fraudAuditPayload);
    }
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Atomic P2P transfer with cross-currency INR conversion and deadlock-free locking.
 * Locks both wallets strictly in ascending wallet_id order using SELECT ... FOR UPDATE.
 */
async function transfer({
  userId,
  recipientWalletId,
  amount,
  pin,
  note = null,
  idempotencyKey = null,
}) {
  await verifyTransactionPin(userId, pin);
  const amountDec = fxService.parsePositiveAmount(amount);
  const amountStr = fxService.toMoneyString(amountDec);
  const referenceKey = idempotencyKey || crypto.randomUUID();
  const cleanNote = note ? String(note).trim().slice(0, 255) : null;

  // Step 1: Resolve sender & recipient wallet IDs (lightweight lookup before locking in ascending order)
  const [senderLookup] = await pool.execute(
    'SELECT id FROM wallets WHERE user_id = ? LIMIT 1',
    [userId]
  );
  if (senderLookup.length === 0) {
    throw new AppError(404, 'WALLET_NOT_FOUND', 'Sender wallet not found.');
  }
  const senderWalletId = Number(senderLookup[0].id);

  const normalizedHandle = String(recipientWalletId || '').trim().toLowerCase();
  const [recipientRows] = await pool.execute(
    `SELECT w.id AS wallet_id, u.wallet_id AS wallet_handle, u.email, u.name
     FROM users u
     INNER JOIN wallets w ON w.user_id = u.id
     WHERE u.wallet_id = ?
     LIMIT 1`,
    [normalizedHandle]
  );
  const recipientRow = recipientRows[0] || null;

  if (!recipientRow) {
    throw new AppError(404, 'RECIPIENT_NOT_FOUND', 'Recipient wallet ID was not found.');
  }

  const receiverWalletId = Number(recipientRow.wallet_id);

  if (senderWalletId === receiverWalletId) {
    throw new AppError(
      400,
      'SELF_TRANSFER_NOT_ALLOWED',
      'Cannot transfer funds to your own wallet.'
    );
  }

  // Deterministic lock order prevents AB-BA deadlocks under concurrent opposite transfers
  const [firstId, secondId] =
    senderWalletId < receiverWalletId
      ? [senderWalletId, receiverWalletId]
      : [receiverWalletId, senderWalletId];

  const conn = await pool.getConnection();
  let fraudAuditPayload = null;

  try {
    await conn.beginTransaction();

    const [firstRows] = await conn.execute(
      'SELECT id, user_id, currency, balance FROM wallets WHERE id = ? FOR UPDATE',
      [firstId]
    );
    const [secondRows] = await conn.execute(
      'SELECT id, user_id, currency, balance FROM wallets WHERE id = ? FOR UPDATE',
      [secondId]
    );

    const lockedMap = new Map();
    if (firstRows[0]) lockedMap.set(Number(firstRows[0].id), firstRows[0]);
    if (secondRows[0]) lockedMap.set(Number(secondRows[0].id), secondRows[0]);

    const sender = lockedMap.get(senderWalletId);
    const receiver = lockedMap.get(receiverWalletId);

    if (!sender) {
      throw new AppError(404, 'WALLET_NOT_FOUND', 'Sender wallet not found.');
    }
    if (!receiver) {
      throw new AppError(404, 'RECIPIENT_NOT_FOUND', 'Recipient wallet not found.');
    }

    const existingOut = await findExistingTx(conn, sender.id, 'TRANSFER_OUT', idempotencyKey);
    if (existingOut && existingOut.status === 'COMPLETED') {
      const [inRows] = await conn.execute(
        `SELECT amount, currency, fx_rate_to_inr
         FROM transactions
         WHERE wallet_id = ? AND tx_type = 'TRANSFER_IN' AND reference_key = ?
         LIMIT 1`,
        [receiver.id, referenceKey]
      );
      const inRow = inRows[0];
      await conn.commit();
      return {
        idempotentReplay: true,
        referenceKey,
        transaction: {
          id: Number(existingOut.id),
          txType: 'TRANSFER_OUT',
          direction: 'DEBIT',
          amount: fxService.toMoneyString(existingOut.amount),
          currency: existingOut.currency,
          inrEquivalent: fxService.toMoneyString(existingOut.inr_equivalent),
          fxRateToInr: fxService.toRateString(existingOut.fx_rate_to_inr),
          status: existingOut.status,
          note: existingOut.note,
        },
        recipient: {
          id: receiverWalletId,
          walletId: recipientRow.wallet_handle,
          name: recipientRow.name,
          email: recipientRow.email,
          creditedAmount: inRow ? fxService.toMoneyString(inRow.amount) : fxService.toMoneyString(existingOut.amount),
          creditedCurrency: inRow ? inRow.currency : receiver.currency,
          fxRateToInr: inRow ? fxService.toRateString(inRow.fx_rate_to_inr) : fxService.toRateString(existingOut.fx_rate_to_inr),
        },
        wallet: {
          id: senderWalletId,
          currency: sender.currency,
          balance: fxService.toMoneyString(sender.balance),
        },
      };
    }

    const senderBalance = new Decimal(sender.balance);
    if (senderBalance.lt(amountDec)) {
      throw new AppError(
        400,
        'INSUFFICIENT_FUNDS',
        `Insufficient balance. Available: ${sender.currency} ${fxService.toMoneyString(senderBalance)}, requested: ${sender.currency} ${amountStr}.`,
        {
          currency: sender.currency,
          available: fxService.toMoneyString(senderBalance),
          requested: amountStr,
        }
      );
    }

    // Server-side FX conversion: sender currency -> INR -> receiver currency
    const conversion = await fxService.convertAmount(
      amountStr,
      sender.currency,
      receiver.currency
    );

    const risk = await fraudService.evaluateOutboundRisk(conn, {
      walletId: sender.id,
      inrEquivalent: conversion.inrEquivalent,
    });

    if (!risk.allowed) {
      fraudAuditPayload = {
        walletId: sender.id,
        counterpartyWalletId: receiver.id,
        txType: 'TRANSFER_OUT',
        amount: amountStr,
        currency: sender.currency,
        inrEquivalent: conversion.inrEquivalent,
        fxRateToInr: conversion.fromRateToInr,
        referenceKey,
        status: 'FAILED',
        note: `[${risk.code}] ${cleanNote || risk.message}`.slice(0, 255),
      };
      throw new AppError(risk.statusCode, risk.code, risk.message, risk.details);
    }

    const newSenderBalance = fxService.toMoneyString(senderBalance.minus(amountDec));
    const newReceiverBalance = fxService.toMoneyString(
      new Decimal(receiver.balance).plus(conversion.convertedAmount)
    );

    await conn.execute('UPDATE wallets SET balance = ? WHERE id = ?', [
      newSenderBalance,
      sender.id,
    ]);
    await conn.execute('UPDATE wallets SET balance = ? WHERE id = ?', [
      newReceiverBalance,
      receiver.id,
    ]);

    const [outResult] = await conn.execute(
      `INSERT INTO transactions
         (wallet_id, counterparty_wallet_id, tx_type, amount, currency, inr_equivalent, fx_rate_to_inr, reference_key, status, note)
       VALUES (?, ?, 'TRANSFER_OUT', ?, ?, ?, ?, ?, 'COMPLETED', ?)`,
      [
        sender.id,
        receiver.id,
        amountStr,
        sender.currency,
        conversion.inrEquivalent,
        conversion.fromRateToInr,
        referenceKey,
        cleanNote,
      ]
    );

    await conn.execute(
      `INSERT INTO transactions
         (wallet_id, counterparty_wallet_id, tx_type, amount, currency, inr_equivalent, fx_rate_to_inr, reference_key, status, note)
       VALUES (?, ?, 'TRANSFER_IN', ?, ?, ?, ?, ?, 'COMPLETED', ?)`,
      [
        receiver.id,
        sender.id,
        conversion.convertedAmount,
        receiver.currency,
        conversion.inrEquivalent,
        conversion.toRateToInr,
        referenceKey,
        cleanNote,
      ]
    );

    await conn.commit();

    return {
      referenceKey,
      transaction: {
        id: Number(outResult.insertId),
        txType: 'TRANSFER_OUT',
        direction: 'DEBIT',
        amount: amountStr,
        currency: sender.currency,
        inrEquivalent: conversion.inrEquivalent,
        fxRateToInr: conversion.fromRateToInr,
        status: 'COMPLETED',
        note: cleanNote,
      },
      recipient: {
        id: receiverWalletId,
        walletId: recipientRow.wallet_handle,
        name: recipientRow.name,
        email: recipientRow.email,
        creditedAmount: conversion.convertedAmount,
        creditedCurrency: receiver.currency,
        fxRateToInr: conversion.toRateToInr,
      },
      fx: {
        fromCurrency: conversion.fromCurrency,
        toCurrency: conversion.toCurrency,
        crossRate: conversion.crossRate,
        fromRateToInr: conversion.fromRateToInr,
        toRateToInr: conversion.toRateToInr,
        inrEquivalent: conversion.inrEquivalent,
        source: conversion.source,
      },
      wallet: {
        id: senderWalletId,
        currency: sender.currency,
        balance: newSenderBalance,
      },
      limits: {
        dailyLimitInr: risk.dailyLimitInr,
        usedLast24hInr: risk.projected24hInr,
        remainingInr: risk.remainingInr,
      },
    };
  } catch (err) {
    await conn.rollback();
    if (fraudAuditPayload) {
      await fraudService.recordFlaggedAudit(fraudAuditPayload);
    }
    throw err;
  } finally {
    conn.release();
  }
}

async function getHistory({ userId, type = null, status = null, page = 1, limit = 20 }) {
  const [walletRows] = await pool.execute(
    'SELECT id, currency FROM wallets WHERE user_id = ? LIMIT 1',
    [userId]
  );
  if (walletRows.length === 0) {
    throw new AppError(404, 'WALLET_NOT_FOUND', 'Wallet not found.');
  }

  const walletId = Number(walletRows[0].id);
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const offset = (safePage - 1) * safeLimit;

  const conditions = ['t.wallet_id = ?'];
  const params = [walletId];

  if (type) {
    conditions.push('t.tx_type = ?');
    params.push(type);
  }
  if (status) {
    conditions.push('t.status = ?');
    params.push(status);
  }

  const whereClause = conditions.join(' AND ');

  const [countRows] = await pool.execute(
    `SELECT COUNT(*) AS total FROM transactions t WHERE ${whereClause}`,
    params
  );
  const total = Number(countRows[0]?.total || 0);

  // LIMIT / OFFSET passed as safe validated integers to avoid mysql2 prepared-statement quirks
  const [rows] = await pool.execute(
    `SELECT
       t.id,
       t.wallet_id,
       t.counterparty_wallet_id,
       t.tx_type,
       t.amount,
       t.currency,
       t.inr_equivalent,
       t.fx_rate_to_inr,
       t.reference_key,
       t.status,
       t.note,
       t.created_at,
       cu.name AS counterparty_name,
       cu.email AS counterparty_email,
       cu.wallet_id AS counterparty_wallet_handle
     FROM transactions t
     LEFT JOIN wallets cw ON cw.id = t.counterparty_wallet_id
     LEFT JOIN users cu ON cu.id = cw.user_id
     WHERE ${whereClause}
     ORDER BY t.created_at DESC, t.id DESC
     LIMIT ${safeLimit} OFFSET ${offset}`,
    params
  );

  const items = rows.map((row) => ({
    id: Number(row.id),
    walletId: Number(row.wallet_id),
    counterpartyWalletId: row.counterparty_wallet_id ? Number(row.counterparty_wallet_id) : null,
    counterpartyWalletHandle: row.counterparty_wallet_handle || null,
    counterpartyName: row.counterparty_name || null,
    counterpartyEmail: row.counterparty_email || null,
    txType: row.tx_type,
    direction: CREDIT_TYPES.has(row.tx_type) ? 'CREDIT' : 'DEBIT',
    amount: fxService.toMoneyString(row.amount),
    currency: row.currency,
    inrEquivalent: fxService.toMoneyString(row.inr_equivalent),
    fxRateToInr: fxService.toRateString(row.fx_rate_to_inr),
    referenceKey: row.reference_key,
    status: row.status,
    note: row.note,
    createdAt: row.created_at,
  }));

  return {
    items,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export { deposit, withdraw, transfer, getHistory };
