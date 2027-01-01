import { Schema, model } from 'mongoose';

export const CATEGORY_KINDS = ['CONSUMIBLE', 'EQUIPO', 'ACCESORIO'] as const;

const categorySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    kind: { type: String, enum: CATEGORY_KINDS, default: 'CONSUMIBLE' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
categorySchema.index({ name: 1 }, { unique: true, collation: { locale: 'es', strength: 1 } });

export const Category = model('Category', categorySchema);