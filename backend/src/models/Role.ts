import { Schema, model } from 'mongoose';

export interface IRole {
  name: string;
  description?: string;
  permissions: string[];
  isSystem?: boolean;
}

const roleSchema = new Schema<IRole>(
  {
    name: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: String,
    permissions: { type: [String], default: [] },
    isSystem: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const Role = model<IRole>('Role', roleSchema);