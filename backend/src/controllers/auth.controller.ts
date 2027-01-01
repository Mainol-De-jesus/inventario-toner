import { Request, Response } from 'express';
import { User } from '../models/User';
import { env } from '../config/env';
import { signAccess, signRefresh, verifyRefresh } from '../utils/jwt';
import { sha256, randomToken } from '../utils/hash';
import { logAudit } from '../services/audit.service';

const REFRESH_COOKIE = 'refreshToken';
const COOKIE_PATH = '/api/auth';
const cookieOpts = {
  httpOnly: true,
  secure: env.isProd,
  sameSite: 'strict' as const,
  path: COOKIE_PATH,
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

const publicUser = (u: any) => ({
  id: u._id,
  name: u.name,
  email: u.email,
  role: u.role?.name,
  permissions: u.role?.permissions ?? [],
  mustChangePassword: !!u.mustChangePassword,
});

function issueSession(res: Response, user: any): string {
  const accessToken = signAccess(String(user._id));
  const refreshToken = signRefresh(String(user._id));
  user.refreshTokenHash = sha256(refreshToken);
  res.cookie(REFRESH_COOKIE, refreshToken, cookieOpts);
  return accessToken;
}

export async function login(req: Request, res: Response) {
  const { email, password } = req.body;
  const user = await User.findOne({ email })
    .select('+passwordHash +refreshTokenHash')
    .populate('role');

  if (!user) {
    await logAudit(req, 'LOGIN_FAIL', { email, status: 401, meta: { reason: 'USER_NOT_FOUND' } });
    return res.status(401).json({ message: 'Credenciales inválidas' });
  }
  if (!user.isActive) {
    await logAudit(req, 'LOGIN_FAIL', { userId: user._id, email, status: 403, meta: { reason: 'INACTIVE' } });
    return res.status(403).json({ message: 'Cuenta desactivada. Contacta al administrador.' });
  }
  if (user.isLocked) {
    await logAudit(req, 'LOGIN_BLOCKED', { userId: user._id, email, status: 423 });
    return res.status(423).json({ message: 'Cuenta bloqueada por intentos fallidos. Contacta al administrador.' });
  }
  if (user.isTemporarilyLocked()) {
    const seconds = Math.ceil((user.lockUntil.getTime() - Date.now()) / 1000);
    await logAudit(req, 'LOGIN_DELAYED', { userId: user._id, email, status: 429 });
    return res.status(429).json({ message: `Espera ${seconds} segundos para volver a intentar.` });
  }

  const ok = await user.comparePassword(password);
  if (!ok) {
    await user.registerFailedAttempt();
    await logAudit(req, 'LOGIN_FAIL', { userId: user._id, email, status: 401, meta: { reason: 'BAD_PASSWORD' } });
    if (user.isLocked) {
      await logAudit(req, 'USER_LOCKED', { userId: user._id, email, entity: 'user', entityId: String(user._id) });
      return res.status(423).json({ message: 'Cuenta bloqueada por intentos fallidos. Contacta al administrador.' });
    }
    return res.status(401).json({ message: 'Credenciales inválidas' });
  }

  const accessToken = issueSession(res, user);
  await user.resetAttempts(); // limpia contador, registra lastLogin y guarda
  await logAudit(req, 'LOGIN_OK', { userId: user._id, email, status: 200 });

  res.json({ accessToken, user: publicUser(user) });
}

export async function refresh(req: Request, res: Response) {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) return res.status(401).json({ message: 'Sesión no encontrada' });

  let payload;
  try {
    payload = verifyRefresh(token);
  } catch {
    res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
    return res.status(401).json({ message: 'Sesión expirada' });
  }

  const user = await User.findById(payload.sub).select('+refreshTokenHash').populate('role');
  const valid = user && user.isActive && !user.isLocked && user.refreshTokenHash === sha256(token);

  if (!valid) {
    if (user) {
      user.refreshTokenHash = null; // posible reutilización de token: se invalida la sesión
      await user.save();
      await logAudit(req, 'REFRESH_REJECTED', { userId: user._id, email: user.email, status: 401 });
    }
    res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
    return res.status(401).json({ message: 'Sesión no válida' });
  }

  const accessToken = issueSession(res, user); // rotación del refresh token
  await user.save();
  res.json({ accessToken, user: publicUser(user) });
}

export async function logout(req: Request, res: Response) {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (token) {
    try {
      const payload = verifyRefresh(token);
      const user = await User.findById(payload.sub);
      if (user) {
        await User.updateOne({ _id: user._id }, { refreshTokenHash: null });
        await logAudit(req, 'LOGOUT', { userId: user._id, email: user.email, status: 200 });
      }
    } catch {
      /* token inválido: solo se limpia la cookie */
    }
  }
  res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
  res.json({ message: 'Sesión cerrada' });
}

export function me(req: Request, res: Response) {
  res.json({ user: publicUser(req.user) });
}

export async function changePassword(req: Request, res: Response) {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.user._id).select('+passwordHash');

  if (!user || !(await user.comparePassword(currentPassword))) {
    return res.status(400).json({ message: 'La contraseña actual es incorrecta' });
  }
  if (currentPassword === newPassword) {
    return res.status(400).json({ message: 'La nueva contraseña debe ser diferente' });
  }

  user.passwordHash = await User.hashPassword(newPassword);
  user.refreshTokenHash = null;
  user.mustChangePassword = false;
  await user.save();

  res.locals.audit = { action: 'PASSWORD_CHANGED', entity: 'user', entityId: String(user._id) };
  res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
  res.json({ message: 'Contraseña actualizada. Inicia sesión nuevamente.' });
}

export async function forgotPassword(req: Request, res: Response) {
  const { email } = req.body;
  const user = await User.findOne({ email });

  if (user && user.isActive) {
    const token = randomToken();
    user.resetTokenHash = sha256(token);
    user.resetTokenExpires = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();
    await logAudit(req, 'PASSWORD_RESET_REQUESTED', { userId: user._id, email });

    // TODO: enviar por correo. Por ahora, solo en desarrollo, se imprime en consola.
    if (!env.isProd) console.log(`Enlace de restablecimiento: ${env.clientUrl}/reset-password?token=${token}`);
  }
  // Misma respuesta exista o no el correo (evita enumeración de usuarios)
  res.json({ message: 'Si el correo existe, recibirás instrucciones para restablecer tu contraseña.' });
}

export async function resetPassword(req: Request, res: Response) {
  const { token, newPassword } = req.body;
  const user = await User.findOne({
    resetTokenHash: sha256(token),
    resetTokenExpires: { $gt: new Date() },
  }).select('+resetTokenHash +resetTokenExpires');

  if (!user) return res.status(400).json({ message: 'El enlace es inválido o expiró' });

  user.passwordHash = await User.hashPassword(newPassword);
  user.resetTokenHash = null;       // un solo uso
  user.resetTokenExpires = null;
  user.refreshTokenHash = null;
  user.mustChangePassword = false;
  user.failedAttempts = 0;
  user.lockUntil = null;            // isLocked solo lo levanta un administrador
  await user.save();

  await logAudit(req, 'PASSWORD_RESET_DONE', { userId: user._id, email: user.email, status: 200 });
  res.json({ message: 'Contraseña restablecida. Ya puedes iniciar sesión.' });
}