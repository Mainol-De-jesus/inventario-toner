import { Router } from 'express';
import { authenticate, authorize } from '../middlewares/auth';
import { auditRequests } from '../middlewares/audit';
import { validate } from '../middlewares/validate';
import { createRoleSchema, updateRoleSchema } from '../validators/role.validator';
import { listRoles, getPermissionCatalog, createRole, updateRole, deleteRole } from '../controllers/role.controller';

const r = Router();
r.use(authenticate, auditRequests);

r.get('/', authorize('role:read'), listRoles);
r.get('/permissions', authorize('role:read'), getPermissionCatalog);
r.post('/', authorize('role:manage'), validate(createRoleSchema), createRole);
r.patch('/:id', authorize('role:manage'), validate(updateRoleSchema), updateRole);
r.delete('/:id', authorize('role:manage'), deleteRole);

export default r;