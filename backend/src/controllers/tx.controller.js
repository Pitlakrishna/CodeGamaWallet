import * as txService from '../services/tx.service.js';

async function deposit(req, res, next) {
  try {
    const data = await txService.deposit({
      userId: req.user.id,
      amount: req.body.amount,
      pin: req.body.pin,
      note: req.body.note,
    });
    return res.status(201).json({
      success: true,
      message: 'Deposit completed successfully.',
      data,
    });
  } catch (err) {
    return next(err);
  }
}

async function withdraw(req, res, next) {
  try {
    const data = await txService.withdraw({
      userId: req.user.id,
      amount: req.body.amount,
      pin: req.body.pin,
      note: req.body.note,
    });
    return res.status(201).json({
      success: true,
      message: 'Withdrawal completed successfully.',
      data,
    });
  } catch (err) {
    return next(err);
  }
}

async function transfer(req, res, next) {
  try {
    const data = await txService.transfer({
      userId: req.user.id,
      recipientEmail: req.body.recipientEmail,
      recipientWalletId: req.body.recipientWalletId,
      amount: req.body.amount,
      pin: req.body.pin,
      note: req.body.note,
    });
    return res.status(201).json({
      success: true,
      message: 'Transfer completed successfully.',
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
