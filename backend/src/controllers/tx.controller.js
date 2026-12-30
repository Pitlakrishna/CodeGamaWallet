import * as txService from '../services/tx.service.js';
import { AppError } from '../middlewares/errorHandler.js';

function getIdempotencyKey(req) {
  const raw = req.get('Idempotency-Key');
  if (!raw) return null;
  const key = raw.trim();
  if (!key) return null;
  if (key.length > 100) {
    throw new AppError(400, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key must be at most 100 characters.');
  }
  return key;
}

async function deposit(req, res, next) {
  try {
    const idempotencyKey = getIdempotencyKey(req);
    const data = await txService.deposit({
      userId: req.user.id,
      amount: req.body.amount,
      pin: req.body.pin,
      note: req.body.note,
      idempotencyKey,
    });
    return res.status(data.idempotentReplay ? 200 : 201).json({
      success: true,
      message: data.idempotentReplay
        ? 'Duplicate request ignored; returning original deposit.'
        : 'Deposit completed successfully.',
      data,
    });
  } catch (err) {
    return next(err);
  }
}

async function withdraw(req, res, next) {
  try {
    const idempotencyKey = getIdempotencyKey(req);
    const data = await txService.withdraw({
      userId: req.user.id,
      amount: req.body.amount,
      pin: req.body.pin,
      note: req.body.note,
      idempotencyKey,
    });
    return res.status(data.idempotentReplay ? 200 : 201).json({
      success: true,
      message: data.idempotentReplay
        ? 'Duplicate request ignored; returning original withdrawal.'
        : 'Withdrawal completed successfully.',
      data,
    });
  } catch (err) {
    return next(err);
  }
}

async function transfer(req, res, next) {
  try {
    const idempotencyKey = getIdempotencyKey(req);
    const data = await txService.transfer({
      userId: req.user.id,
      recipientWalletId: req.body.recipientWalletId,
      amount: req.body.amount,
      pin: req.body.pin,
      note: req.body.note,
      idempotencyKey,
    });
    return res.status(data.idempotentReplay ? 200 : 201).json({
      success: true,
      message: data.idempotentReplay
        ? 'Duplicate request ignored; returning original transfer.'
        : 'Transfer completed successfully.',
      data,
    });
  } catch (err) {
    return next(err);
  }
}

async function getHistory(req, res, next) {
  try {
    const data = await txService.getHistory({
      userId: req.user.id,
      type: req.query.type,
      status: req.query.status,
      page: req.query.page,
      limit: req.query.limit,
    });
    return res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    return next(err);
  }
}

export { deposit, withdraw, transfer, getHistory };
