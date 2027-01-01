import { z } from 'zod';
import { PERMISSION_SET } from '../config/permissions';

const name = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9ÁÉÍÓÚÑáéíóúñ _-]{3,30}$/, 'Nombre inválido (3 a 30 caracteres: letras, números, espacio, - o _)');

const permissions = z.array(z.string().refine((p) => PERMISSION_SET.has(p), 'Permiso inválido')).max(100);

export const createRoleSchema = z
  .object({ name, description: z.string().trim().max(120).optional(), permissions })
  .strict();

export const updateRoleSchema = z
  .object({ description: z.string().trim().max(120), permissions })
  .partial()
  .strict();