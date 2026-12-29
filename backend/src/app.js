import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import env from './config/env.js';
import { SUPPORTED_CURRENCIES, DEFAULT_CURRENCY } from './config/rates.js';
import { generalLimiter } from './middlewares/rateLimiter.js';
import { AppError, notFoundHandler, errorHandler } from './middlewares/errorHandler.js';
import authRoutes from './routes/auth.routes.js';
import walletRoutes from './routes/wallet.routes.js';
import txRoutes from './routes/tx.routes.js';

const app = express();

// Trust first proxy if deployed behind Nginx/Render/Railway so rate-limit IPs are accurate
app.set('trust proxy', 1);

app.use(helmet());

const allowedOrigins = env.corsOrigin
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new AppError(403, 'CORS_ORIGIN_DENIED', `Origin ${origin} not allowed by CORS policy.`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false }));

// General rate limiter across all API endpoints
app.use('/api', generalLimiter);

app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'codegama-wallet-api',
    defaultCurrency: DEFAULT_CURRENCY,
    supportedCurrencies: SUPPORTED_CURRENCIES,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/transactions', txRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
