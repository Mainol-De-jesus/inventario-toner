import { Schema, model } from 'mongoose';

const brandSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
// Único sin distinguir mayúsculas/minúsculas ni tildes ("HP" = "hp", "Tóner" = "Toner")
brandSchema.index({ name: 1 }, { unique: true, collation: { locale: 'es', strength: 1 } });

export const Brand = model('Brand', brandSchema);