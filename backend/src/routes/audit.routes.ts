import { Router } from 'express';
import { authenticate, authorize } from '../middlewares/auth';
import { listAudit, listActions, exportAudit } from '../controllers/audit.controller';

const r = Router();
r.use(authenticate, authorize('audit:read'));

r.get('/actions', listActions);
r.get('/export', exportAudit);
r.get('/', listAudit);

export default r;