import { ZodError } from 'zod';
import env from '../config/env.js';

class AppError extends Error {
  constructor(statusCode, code, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Error.captureStackTrace?.(this, AppError);
  }
}

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found.`,
    },
  });
}

function mapMysqlError(err) {
  switch (err.code) {
    case 'ER_DUP_ENTRY':
      return new AppError(409, 'DUPLICATE_ENTRY', 'A record with the given unique value already exists.');
    case 'ER_CHECK_CONSTRAINT_VIOLATED':
      return new AppError(400, 'CONSTRAINT_VIOLATION', 'Transaction violates a database integrity constraint.');
    case 'ER_LOCK_DEADLOCK':
      return new AppError(409, 'LOCK_DEADLOCK', 'Concurrent transaction conflict detected. Please retry.');
    case 'ER_LOCK_WAIT_TIMEOUT':
      return new AppError(503, 'LOCK_WAIT_TIMEOUT', 'Wallet is temporarily busy processing another transaction. Please retry.');
    case 'ER_NO_REFERENCED_ROW_2':
      return new AppError(404, 'REFERENCE_NOT_FOUND', 'Referenced account or wallet does not exist.');
    case 'ECONNREFUSED':
    case 'PROTOCOL_CONNECTION_LOST':
    case 'ER_ACCESS_DENIED_ERROR':
    case 'ER_BAD_DB_ERROR':
      return new AppError(503, 'DATABASE_UNAVAILABLE', 'Database connection error. Please check MySQL configuration.');
    default:
      return null;
  }
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let mapped = err;

  if (err instanceof ZodError) {
    const fieldErrors = {};
    for (const issue of err.issues) {
      const key = issue.path.join('.') || '_root';
      if (!fieldErrors[key]) fieldErrors[key] = [];
      fieldErrors[key].push(issue.message);
    }
    mapped = new AppError(400, 'VALIDATION_ERROR', 'Request validation failed.', { fieldErrors });
  } else if (err?.name === 'TokenExpiredError') {
    mapped = new AppError(401, 'TOKEN_EXPIRED', 'Authentication token has expired. Please log in again.');
  } else if (err?.name === 'JsonWebTokenError') {
    mapped = new AppError(401, 'INVALID_TOKEN', 'Invalid authentication token.');
  } else if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    mapped = new AppError(400, 'INVALID_JSON', 'Malformed JSON request body.');
  } else if (!(err instanceof AppError) && err?.code) {
    const dbErr = mapMysqlError(err);
    if (dbErr) mapped = dbErr;
  }

  const statusCode = mapped instanceof AppError ? mapped.statusCode : 500;
  const code = mapped instanceof AppError ? mapped.code : 'INTERNAL_ERROR';
  const message =
    mapped instanceof AppError
      ? mapped.message
      : 'An unexpected server error occurred.';

  if (statusCode >= 500) {
    console.error('[ERROR]', err);
  }

  const payload = {
    success: false,
    error: {
      code,
      message,
    },
  };

  if (mapped instanceof AppError && mapped.details) {
    payload.error.details = mapped.details;
  }

  if (env.nodeEnv !== 'production' && statusCode >= 500 && err?.message) {
    payload.error.debug = err.message;
  }

  res.status(statusCode).json(payload);
}

export { AppError, notFoundHandler, errorHandler };
