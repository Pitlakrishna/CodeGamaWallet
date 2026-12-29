import express from 'express';
import { z } from 'zod';
import Decimal from 'decimal.js';
import * as txController from '../controllers/tx.controller.js';
import { authenticate } from '../middlewares/auth.js';
import { txLimiter } from '../middlewares/rateLimiter.js';
import { validate } from '../middlewares/validate.js';

const router = express.Router();

const amountSchema = z
  .union([z.number(), z.string()])
  .transform((val) => String(val).trim())
  .refine((val) => /^\d+(\.\d{1,4})?$/.test(val), {
    message: 'Amount must be a positive number with up to 4 decimal places.',
  })
  .refine(
    (val) => {
      const d = new Decimal(val);
      return d.isFinite() && d.gt(0) && d.lte('1000000000');
    },
    { message: 'Amount must be greater than 0 and at most 1,000,000,000.' }
  );

const noteSchema = z.string().trim().max(255, 'Note must be at most 255 characters.').optional().nullable();
const pinSchema = z.string().trim().regex(/^\d{6}$/, 'Transaction PIN must be exactly 6 digits.');

const depositSchema = z.object({
  amount: amountSchema,
  pin: pinSchema,
  note: noteSchema,
});

const withdrawSchema = z.object({
  amount: amountSchema,
  pin: pinSchema,
  note: noteSchema,
});

const transferSchema = z
  .object({
    recipientEmail: z
      .string()
      .trim()
      .toLowerCase()
      .email('Recipient email must be valid.')
      .optional(),
    recipientWalletId: z
      .union([z.number(), z.string()])
      .transform((v) => Number(v))
      .refine((v) => Number.isInteger(v) && v > 0, {
        message: 'recipientWalletId must be a positive integer.',
      })
      .optional(),
    amount: amountSchema,
    pin: pinSchema,
    note: noteSchema,
  })
  .refine((data) => Boolean(data.recipientEmail) || Boolean(data.recipientWalletId), {
    message: 'Provide either recipientEmail or recipientWalletId.',
    path: ['recipientEmail'],
  });

const historyQuerySchema = z.object({
  type: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.enum(['DEPOSIT', 'WITHDRAWAL', 'TRANSFER_IN', 'TRANSFER_OUT']))
    .optional(),
  status: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.enum(['COMPLETED', 'FLAGGED', 'FAILED']))
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

router.use(authenticate);

// Strict per-user rate limit on all state-changing money movement endpoints
router.post('/deposit', txLimiter, validate({ body: depositSchema }), txController.deposit);
router.post('/withdraw', txLimiter, validate({ body: withdrawSchema }), txController.withdraw);
router.post('/transfer', txLimiter, validate({ body: transferSchema }), txController.transfer);

// Read endpoint uses the general API limiter mounted in app.js
router.get('/history', validate({ query: historyQuerySchema }), txController.getHistory);

export default router;
