import express from 'express';
import { z } from 'zod';
import * as walletController from '../controllers/wallet.controller.js';
import { authenticate } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { SUPPORTED_CURRENCIES } from '../config/rates.js';

const router = express.Router();

const currencySchema = z.object({
  currency: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => SUPPORTED_CURRENCIES.includes(v), {
      message: `Currency must be one of: ${SUPPORTED_CURRENCIES.join(', ')}.`,
    }),
});

router.use(authenticate);

router.get('/balance', walletController.getBalance);
router.get('/limits', walletController.getLimits);
router.get('/rates', walletController.getRates);
router.patch('/currency', validate({ body: currencySchema }), walletController.switchCurrency);

export default router;
