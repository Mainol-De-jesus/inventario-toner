import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'ID inválido');

export const passwordRule = z
  .string()
  .min(8, 'Mínimo 8 caracteres')
  .max(72, 'Máximo 72 caracteres')
  .regex(/[a-z]/, 'Debe incluir una minúscula')
  .regex(/[A-Z]/, 'Debe incluir una mayúscula')
  .regex(/\d/, 'Debe incluir un número');

const email = z.string().trim().toLowerCase().email().max(120);

export const loginSchema = z.object({ email, password: z.string().min(1).max(72) }).strict();

export const forgotSchema = z.object({ email }).strict();

export const resetSchema = z
  .object({ token: z.string().regex(/^[a-f\d]{64}$/i), newPassword: passwordRule })
  .strict();

export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1).max(72), newPassword: passwordRule })
  .strict();

export const createUserSchema = z
  .object({ name: z.string().trim().min(2).max(80), email, password: passwordRule, role: objectId })
  .strict();

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    role: objectId.optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const adminResetSchema = z.object({ newPassword: passwordRule }).strict();