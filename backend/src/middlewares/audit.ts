import { Request, Response, NextFunction } from 'express';
import { logAudit } from '../services/audit.service';

const LOG_READS = false; // pon true para registrar también las consultas (GET)

export function auditRequests(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'GET' && !LOG_READS) return next();

  res.on('finish', () => {
    const a = res.locals.audit ?? {};
    void logAudit(req, a.action ?? `${req.method} ${req.baseUrl}${req.route?.path ?? ''}`, {
      entity: a.entity,
      entityId: a.entityId,
      status: res.statusCode,
      meta: a.meta,
    });
  });
  next();
}