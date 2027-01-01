import { Router } from 'express';
import { authenticate } from '../middlewares/auth';
import { getDashboard } from '../controllers/dashboard.controller';

const r = Router();
r.get('/', authenticate, getDashboard); // cada sección se filtra por permisos dentro del controlador
export default r;