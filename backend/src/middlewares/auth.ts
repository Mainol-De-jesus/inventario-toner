import { Request, Response, NextFunction } from 'express';
import { User } from '../models/User';
import { verifyAccess } from '../utils/jwt';
import { logAudit } from '../services/audit.service';

declare global {
  namespace Express {
    interface Request {
      user?: any;
    }
  }
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'No autenticado' });
  }
  try {
    const payload = verifyAccess(header.slice(7));
    const user = await User.findById(payload.sub).populate('role');
    if (!user || !user.isActive || user.isLocked) {
      return res.status(401).json({ message: 'Sesión no válida' });
    }
    // Contraseña temporal: solo puede consultar su sesión y cambiarla
    if (user.mustChangePassword && !/^\/api\/auth\/(me|change-password)\/?(\?.*)?$/.test(req.originalUrl)) {
      return res.status(403).json({
        message: 'Debes cambiar tu contraseña para continuar',
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
    }
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ message: 'Token inválido o expirado' });
  }
}

/** Exige TODOS los permisos indicados. */
export const authorize =
  (...required: string[]) =>
  async (req: Request, res: Response, next: NextFunction) => {
    const granted: string[] = req.user?.role?.permissions ?? [];
    if (required.every((p) => granted.includes(p))) return next();

    await logAudit(req, 'ACCESS_DENIED', { status: 403, meta: { required } });
    return res.status(403).json({ message: 'No tienes permiso para esta acción' });
  };