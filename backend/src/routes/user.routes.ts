import { Router } from 'express';
import { authenticate, authorize } from '../middlewares/auth';
import { auditRequests } from '../middlewares/audit';
import { validate } from '../middlewares/validate';
import { createUserSchema, updateUserSchema, adminResetSchema } from '../validators/auth.validator';
import { listUsers, createUser, updateUser, unlockUser, adminResetPassword } from '../controllers/user.controller';

const r = Router();
r.use(authenticate, auditRequests);

r.get('/', authorize('user:read'), listUsers);
r.post('/', authorize('user:create'), validate(createUserSchema), createUser);
r.patch('/:id', authorize('user:update'), validate(updateUserSchema), updateUser);
r.post('/:id/unlock', authorize('user:unlock'), unlockUser);
r.post('/:id/reset-password', authorize('user:reset-password'), validate(adminResetSchema), adminResetPassword);

export default r;