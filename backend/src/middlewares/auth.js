import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import { AppError } from './errorHandler.js';

function authenticate(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return next(
      new AppError(401, 'UNAUTHORIZED', 'Authorization header with Bearer token is required.')
    );
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Bearer token is empty.'));
  }

  try {
    const payload = jwt.verify(token, env.jwt.secret);
    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      return next(new AppError(401, 'INVALID_TOKEN', 'Invalid token subject claim.'));
    }

    req.user = {
      id: userId,
      email: payload.email,
    };
    return next();
  } catch (err) {
    return next(err);
  }
}

export { authenticate };
