import * as authService from '../services/auth.service.js';

async function register(req, res, next) {
  try {
    const result = await authService.register(req.body);
    return res.status(201).json({
      success: true,
      message: 'Account and INR wallet created successfully.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const result = await authService.login(req.body);
    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function me(req, res, next) {
  try {
    const result = await authService.getProfile(req.user.id);
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function setPin(req, res, next) {
  try {
    const result = await authService.setPin(req.user.id, req.body.pin);
    return res.status(200).json({
      success: true,
      message: '6-digit transaction PIN set successfully.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

export { register, login, me, setPin };
