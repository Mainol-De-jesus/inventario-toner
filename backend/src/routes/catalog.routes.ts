import { Router } from 'express';
import { authenticate, authorize } from '../middlewares/auth';
import { auditRequests } from '../middlewares/audit';
import { validate } from '../middlewares/validate';
import { Brand } from '../models/Brand';
import { Category } from '../models/Category';
import { catalogController } from '../controllers/catalog.controller';
import { brandSchema, brandUpdateSchema, categorySchema, categoryUpdateSchema } from '../validators/catalog.validator';

function buildRouter(ctrl: ReturnType<typeof catalogController>, create: any, update: any, read: string, manage: string) {
  const r = Router();
  r.use(authenticate, auditRequests);
  r.get('/', authorize(read), ctrl.list);
  r.post('/', authorize(manage), validate(create), ctrl.create);
  r.patch('/:id', authorize(manage), validate(update), ctrl.update);
  r.delete('/:id', authorize(manage), ctrl.remove);
  return r;
}

export const brandRouter = buildRouter(
  catalogController(Brand, 'BRAND', 'brand'), brandSchema, brandUpdateSchema, 'brand:read', 'brand:manage'
);
export const categoryRouter = buildRouter(
  catalogController(Category, 'CATEGORY', 'category'), categorySchema, categoryUpdateSchema, 'category:read', 'category:manage'
);