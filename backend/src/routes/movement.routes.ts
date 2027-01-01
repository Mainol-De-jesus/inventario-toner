import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, authorize } from '../middlewares/auth';
import { auditRequests } from '../middlewares/audit';
import { validate } from '../middlewares/validate';
import { createMovementSchema } from '../validators/movement.validator';
import { createMovement, listMovements, exportMovements } from '../controllers/movement.controller';

const PERMISSION_BY_TYPE: Record<string, string> = {
  IN: 'movement:in',
  OUT: 'movement:out',
  ADJUST: 'movement:adjust',
};

const requireTypePermission = (req: Request, res: Response, next: NextFunction) => {
  const permission = PERMISSION_BY_TYPE[req.body.type];
  if (!permission) return res.status(400).json({ message: 'Tipo de movimiento inválido' });
  return authorize(permission)(req, res, next);
};

const r = Router();
r.use(authenticate, auditRequests);

r.get('/', authorize('movement:read'), listMovements);
r.get('/export', authorize('report:read'), exportMovements);
r.post('/', validate(createMovementSchema), requireTypePermission, createMovement);

export default r;