import { Request } from 'express';
import { AuditLog } from '../models/AuditLog';

interface AuditOpts {
  userId?: unknown;
  email?: string;
  entity?: string;
  entityId?: string;
  status?: number;
  meta?: Record<string, unknown>;
}

export async function logAudit(req: Request, action: string, opts: AuditOpts = {}) {
  try {
    const userAgent = req.get('user-agent');
    await AuditLog.create({
      user: opts.userId ?? req.user?._id ?? null,
      email: opts.email ?? req.user?.email,
      action,
      method: req.method,
      path: req.originalUrl,
      ...(req.ip !== undefined && { ip: req.ip }),
      ...(userAgent ? { userAgent } : {}),
      ...(opts.entity !== undefined && { entity: opts.entity }),
      ...(opts.entityId !== undefined && { entityId: opts.entityId }),
      ...(opts.status !== undefined && { status: opts.status }),
      ...(opts.meta !== undefined && { meta: opts.meta }),
    });
  } catch (err) {
    console.error('Error registrando auditoría:', (err as Error).message);
  }
}