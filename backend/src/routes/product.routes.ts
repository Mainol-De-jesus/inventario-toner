import { Router } from 'express';
import { authenticate, authorize } from '../middlewares/auth';
import { auditRequests } from '../middlewares/audit';
import { validate } from '../middlewares/validate';
import { createProductSchema, updateProductSchema } from '../validators/catalog.validator';
import {
  listProducts, listAlerts, getProduct, getByBarcode, createProduct, updateProduct, deactivateProduct,
} from '../controllers/product.controller';

const r = Router();
r.use(authenticate, auditRequests);

// Las rutas fijas van antes de "/:id"
r.get('/alerts', authorize('stock:read'), listAlerts);
r.get('/barcode/:code', authorize('product:read'), getByBarcode);

r.get('/', authorize('product:read'), listProducts);
r.get('/:id', authorize('product:read'), getProduct);
r.post('/', authorize('product:create'), validate(createProductSchema), createProduct);
r.patch('/:id', authorize('product:update'), validate(updateProductSchema), updateProduct);
r.delete('/:id', authorize('product:delete'), deactivateProduct);

export default r;