import { Schema, model, Types } from 'mongoose';

export const UNITS = ['UNIDAD', 'CAJA', 'PAQUETE', 'ROLLO'] as const;

export interface IProduct {
  sku: string;
  barcode?: string;
  name: string;
  brand: Types.ObjectId;
  modelo?: string;
  category: Types.ObjectId;
  compatiblePrinters: string[];
  description?: string;
  location?: string;
  unit: (typeof UNITS)[number];
  stock: number;
  minStock: number;
  maxStock: number;
  requiredQty: number;
  isActive: boolean;
}

const productSchema = new Schema<IProduct>(
  {
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
    barcode: { type: String, trim: true, unique: true, sparse: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    brand: { type: Schema.Types.ObjectId, ref: 'Brand', required: true, index: true },
    modelo: { type: String, trim: true, maxlength: 80 },
    category: { type: Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    compatiblePrinters: { type: [String], default: [] },
    description: { type: String, trim: true, maxlength: 500 },
    location: { type: String, trim: true, maxlength: 60 },
    unit: { type: String, enum: UNITS, default: 'UNIDAD' },
    stock: { type: Number, default: 0, min: 0 },     // solo lo modifican los movimientos
    minStock: { type: Number, default: 0, min: 0 },
    maxStock: { type: Number, default: 0, min: 0 },  // 0 = sin máximo
    requiredQty: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

productSchema.index({ name: 1 });

// OUT = sin existencias | LOW = en/bajo el mínimo | OVER = sobre el máximo | OK
productSchema.virtual('stockStatus').get(function () {
  if (this.stock === 0) return 'OUT';
  if (this.minStock > 0 && this.stock <= this.minStock) return 'LOW';
  if (this.maxStock > 0 && this.stock > this.maxStock) return 'OVER';
  return 'OK';
});

// Cantidad sugerida a comprar para volver al nivel requerido
productSchema.virtual('toBuy').get(function () {
  if (!(this.minStock > 0 && this.stock <= this.minStock)) return 0;
  const target = this.requiredQty > 0 ? this.requiredQty : this.maxStock;
  return Math.max(target - this.stock, 0);
});

export const Product = model<IProduct>('Product', productSchema);