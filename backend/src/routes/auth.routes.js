import express from 'express';
import { z } from 'zod';
import * as authController from '../controllers/auth.controller.js';
import { authenticate } from '../middlewares/auth.js';
import { txLimiter } from '../middlewares/rateLimiter.js';
import { validate } from '../middlewares/validate.js';

const router = express.Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(120),
  email: z.string().trim().toLowerCase().email('Please provide a valid email address.').max(255),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(72, 'Password must be at most 72 characters.'),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, 'Country must be a 2-letter ISO code (e.g. IN, US, GB, EU).')
    .optional()
    .default('IN'),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please provide a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const setPinSchema = z.object({
  pin: z.string().trim().regex(/^\d{6}$/, 'PIN must be exactly 6 digits.'),
});

router.post('/register', validate({ body: registerSchema }), authController.register);
router.post('/login', validate({ body: loginSchema }), authController.login);
router.get('/me', authenticate, authController.me);
router.post('/pin', authenticate, txLimiter, validate({ body: setPinSchema }), authController.setPin);

export default router;
