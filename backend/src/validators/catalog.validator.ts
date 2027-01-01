import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'ID inválido');
const name = z.string().trim().min(2).max(60);
const KINDS = ['CONSUMIBLE', 'EQUIPO', 'ACCESORIO'] as const;
const UNITS = ['UNIDAD', 'CAJA', 'PAQUETE', 'ROLLO'] as const;

// ---- Marcas y categorías ----
export const brandSchema = z.object({ name }).strict();
export const brandUpdateSchema = z.object({ name, isActive: z.boolean() }).partial().strict();

export const categorySchema = z.object({ name, kind: z.enum(KINDS) }).strict();
export const categoryUpdateSchema = z
  .object({ name, kind: z.enum(KINDS), isActive: z.boolean() })
  .partial()
  .strict();

// ---- Productos ----
const barcode = z.string().trim().regex(/^[A-Za-z0-9\-._/+]{3,64}$/, 'Código de barras inválido');
const qty = z.number().int().min(0).max(1_000_000);

const productShape = {
  sku: z.string().trim().min(2).max(40),
  barcode: barcode,
  name: z.string().trim().min(2).max(120),
  brand: objectId,
  modelo: z.string().trim().max(80),
  category: objectId,
  compatiblePrinters: z.array(z.string().trim().min(1).max(60)).max(30),
  description: z.string().trim().max(500),
  location: z.string().trim().max(60),
  unit: z.enum(UNITS),
  minStock: qty,
  maxStock: qty,
  requiredQty: qty,
};

const levelsOk = (d: { minStock?: number | undefined; maxStock?: number | undefined }) =>
  d.minStock === undefined || d.maxStock === undefined || d.maxStock === 0 || d.minStock <= d.maxStock;

export const createProductSchema = z
  .object(productShape)
  .partial({
    barcode: true, modelo: true, compatiblePrinters: true, description: true,
    location: true, unit: true, minStock: true, maxStock: true, requiredQty: true,
  })
  .strict()
  .refine(levelsOk, { message: 'El stock mínimo no puede ser mayor que el máximo', path: ['minStock'] });

export const updateProductSchema = z
  .object(productShape)
  .partial()
  .extend({ barcode: barcode.nullable().optional(), isActive: z.boolean().optional() })
  .strict()
  .refine(levelsOk, { message: 'El stock mínimo no puede ser mayor que el máximo', path: ['minStock'] });