import { Request, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { AuditLog } from '../models/AuditLog';
import { HttpError } from '../utils/httpError';
import { asString, dateRange, escapeRegex, pagination } from '../utils/query';
import { EXPORT_LIMIT, fmtDate, sendCsv, toCsv } from '../utils/csv';
import { logAudit } from '../services/audit.service';

const SECURITY_ACTIONS = [
  'LOGIN_FAIL', 'LOGIN_BLOCKED', 'LOGIN_DELAYED', 'USER_LOCKED', 'USER_UNLOCKED', 'ACCESS_DENIED', 'REFRESH_REJECTED',
  'PASSWORD_CHANGED', 'PASSWORD_RESET_REQUESTED', 'PASSWORD_RESET_DONE', 'USER_PASSWORD_RESET_BY_ADMIN', 'ADMIN_PASSWORD_RESET_CLI',
];

const GROUPS = new Map<string, Record<string, unknown>>([
  ['security', { $in: SECURITY_ACTIONS }],
  ['changes', { $regex: '^(USER|BRAND|CATEGORY|PRODUCT|ROLE)_' }],
  ['movements', { $regex: '^MOVEMENT' }],
]);

function buildFilter(req: Request) {
  const filter: Record<string, any> = {};

  const user = asString(req.query.user);
  if (user) {
    if (!isValidObjectId(user)) throw new HttpError(400, 'user inválido');
    filter.user = user;
  }

  const action = asString(req.query.action).trim();
  if (action) {
    if (!/^[\w :/.\-]{1,100}$/.test(action)) throw new HttpError(400, 'action inválida');
    filter.action = action;
  } else {
    const group = GROUPS.get(asString(req.query.group));
    if (group) filter.action = group;
  }

  const search = asString(req.query.search).trim().slice(0, 80);
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ email: rx }, { ip: rx }, { path: rx }];
  }

  const range = dateRange(req.query);
  if (range) filter.createdAt = range;
  return filter;
}

export async function listAudit(req: Request, res: Response) {
  const { page, limit, skip } = pagination(req.query, 50, 200);
  const filter = buildFilter(req);

  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(filter),
  ]);
  res.json({ items, total, page, limit });
}

export async function listActions(_req: Request, res: Response) {
  const actions = (await AuditLog.distinct('action')) as string[];
  res.json(actions.sort());
}

export async function exportAudit(req: Request, res: Response) {
  const rows = await AuditLog.find(buildFilter(req)).sort({ createdAt: -1 }).limit(EXPORT_LIMIT).lean();

  const csv = toCsv(
    ['Fecha', 'Usuario', 'Acción', 'Entidad', 'ID entidad', 'Método', 'Ruta', 'Estado', 'IP', 'Navegador', 'Detalles'],
    rows.map((a: any) => [
      fmtDate(a.createdAt), a.email, a.action, a.entity, a.entityId, a.method, a.path, a.status, a.ip, a.userAgent,
      a.meta ? JSON.stringify(a.meta) : '',
    ])
  );
  await logAudit(req, 'AUDIT_EXPORTED', { meta: { rows: rows.length } });
  sendCsv(res, 'auditoria', csv);
}