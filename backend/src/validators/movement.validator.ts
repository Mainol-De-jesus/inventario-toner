import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'ID inválido');

const REASONS: Record<string, string[]> = {
  IN: ['COMPRA', 'DEVOLUCION', 'DONACION', 'OTRO'],
  OUT: ['CONSUMO', 'ENTREGA', 'REEMPLAZO', 'BAJA', 'OTRO'],
  ADJUST: ['CONTEO', 'DANO', 'CORRECCION', 'OTRO'],
};

const item = z
  .object({
    product: objectId.optional(),
    barcode: z.string().trim().regex(/^[A-Za-z0-9\-._/+]{2,64}$/, 'Código inválido').optional(),
    quantity: z
      .number()
      .int()
      .min(-100000)
      .max(100000)
      .refine((n) => n !== 0, 'La cantidad no puede ser 0'),
  })
  .strict()
  .refine((i) => !!i.product !== !!i.barcode, { message: 'Indica product o barcode (solo uno)' });

export const createMovementSchema = z
  .object({
    type: z.enum(['IN', 'OUT', 'ADJUST']),
    method: z.enum(['SCAN', 'MANUAL']),
    reason: z.string().trim().toUpperCase().max(30),
    items: z.array(item).min(1).max(50),
    requestId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/).optional(),
    department: z.string().trim().min(2).max(80).optional(),
    printer: z.string().trim().max(80).optional(),
    receivedBy: z.string().trim().max(80).optional(),
    supplier: z.string().trim().max(80).optional(),
    reference: z.string().trim().max(60).optional(),
    notes: z.string().trim().max(300).optional(),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (!REASONS[d.type]?.includes(d.reason)) {
      ctx.addIssue({ code: 'custom', path: ['reason'], message: `Motivo inválido para ${d.type}` });
    }
    if (d.type !== 'ADJUST') {
      d.items.forEach((it, i) => {
        if (it.quantity < 1) {
          ctx.addIssue({ code: 'custom', path: ['items', i, 'quantity'], message: 'Debe ser mayor a 0' });
        }
      });
    }
    if (d.type === 'OUT' && !d.department) {
      ctx.addIssue({ code: 'custom', path: ['department'], message: 'El área es obligatoria en una salida' });
    }
    if (d.type === 'ADJUST' && (!d.notes || d.notes.length < 5)) {
      ctx.addIssue({ code: 'custom', path: ['notes'], message: 'Un ajuste requiere una justificación (mín. 5 caracteres)' });
    }
    if (d.reason === 'OTRO' && !d.notes) {
      ctx.addIssue({ code: 'custom', path: ['notes'], message: 'Describe el motivo en las notas' });
    }
  });