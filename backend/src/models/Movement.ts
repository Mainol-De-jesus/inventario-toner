import { Schema, model, Types } from 'mongoose';

export const MOVEMENT_TYPES = ['IN', 'OUT', 'ADJUST'] as const;
export const MOVEMENT_METHODS = ['SCAN', 'MANUAL'] as const;

export interface IMovement {
  batchId: string;
  line: number;
  product: Types.ObjectId;
  type: (typeof MOVEMENT_TYPES)[number];
  method: (typeof MOVEMENT_METHODS)[number];
  reason: string;
  quantity: number;     // siempre positivo
  delta: number;        // con signo: +entra / -sale
  stockBefore: number;
  stockAfter: number;
  user: Types.ObjectId;
  department?: string;  // área que recibe (salidas)
  printer?: string;     // impresora/equipo destino
  receivedBy?: string;  // persona que recibe
  supplier?: string;    // proveedor (entradas)
  reference?: string;   // factura / orden / ticket
  notes?: string;
}

const movementSchema = new Schema<IMovement>(
  {
    batchId: { type: String, required: true },
    line: { type: Number, required: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    type: { type: String, enum: MOVEMENT_TYPES, required: true },
    method: { type: String, enum: MOVEMENT_METHODS, required: true },
    reason: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    delta: { type: Number, required: true },
    stockBefore: { type: Number, required: true },
    stockAfter: { type: Number, required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    department: String,
    printer: String,
    receivedBy: String,
    supplier: String,
    reference: String,
    notes: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

movementSchema.index({ batchId: 1, line: 1 }, { unique: true }); // base del anti-duplicado
movementSchema.index({ createdAt: -1 });
movementSchema.index({ product: 1, createdAt: -1 });
movementSchema.index({ type: 1, createdAt: -1 });
movementSchema.index({ user: 1, createdAt: -1 });

// Inmutabilidad: los movimientos no se modifican ni se borran
['updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndDelete', 'findOneAndReplace',
 'replaceOne', 'deleteOne', 'deleteMany'].forEach((op) => {
  movementSchema.pre(op as any, function () {
    throw new Error('Los movimientos son inmutables. Usa un ajuste para corregir.');
  });
});

export const Movement = model<IMovement>('Movement', movementSchema);