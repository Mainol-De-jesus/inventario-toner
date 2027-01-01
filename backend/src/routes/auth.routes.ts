import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { login, refresh, logout, me, changePassword, forgotPassword, resetPassword } from '../controllers/auth.controller';
import { authenticate } from '../middlewares/auth';
import { auditRequests } from '../middlewares/audit';
import { validate } from '../middlewares/validate';
import { loginSchema, forgotSchema, resetSchema, changePasswordSchema } from '../validators/auth.validator';

const r = Router();

// Solo cuentan los intentos fallidos; ajusta "limit" si varios usuarios comparten la misma IP
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Demasiados intentos. Intenta más tarde.' },
});

r.post('/login', authLimiter, validate(loginSchema), login);
r.post('/refresh', refresh);
r.post('/logout', logout);
r.post('/forgot-password', authLimiter, validate(forgotSchema), forgotPassword);
r.post('/reset-password', authLimiter, validate(resetSchema), resetPassword);
r.get('/me', authenticate, me);
r.post('/change-password', authenticate, auditRequests, validate(changePasswordSchema), changePassword);

export default r;