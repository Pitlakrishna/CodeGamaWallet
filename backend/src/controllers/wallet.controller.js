import * as walletService from '../services/wallet.service.js';
import * as fxService from '../services/fx.service.js';
import env from '../config/env.js';

async function getBalance(req, res, next) {
  try {
    const data = await walletService.getBalance(req.user.id);
    return res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    return next(err);
  }
}

async function switchCurrency(req, res, next) {
  try {
    const data = await walletService.switchCurrency(req.user.id, req.body.currency);
    return res.status(200).json({
      success: true,
      message: data.converted
        ? `Wallet converted from ${data.previousCurrency} to ${data.currency}.`
        : `Wallet is already denominated in ${data.currency}.`,
      data,
    });
  } catch (err) {
    return next(err);
  }
}

async function getRates(req, res, next) {
  try {
    const rateData = await fxService.getRatesToInr();
    return res.status(200).json({
      success: true,
      data: {
        ...rateData,
        supportedCurrencies: fxService.SUPPORTED_CURRENCIES,
        limits: {
          dailyLimitInr: env.fraud.dailyLimitInr,
          dailyLimitUsdEquivalent: env.fraud.dailyLimitUsdEquivalent,
          highValueThresholdInr: env.fraud.highValueThresholdInr,
          burstMaxCount: env.fraud.burstMaxCount,
          burstWindowMinutes: env.fraud.burstWindowMinutes,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getLimits(req, res, next) {
  try {
    const data = await walletService.getLimits(req.user.id);
    return res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    return next(err);
  }
}

export { getBalance, getLimits, switchCurrency, getRates };
