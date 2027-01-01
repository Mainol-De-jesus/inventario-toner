import { Schema, model, Types, HydratedDocument } from 'mongoose';
import bcrypt from 'bcrypt';
import { env } from '../config/env';

export interface IUser {
  name: string;
  email: string;
  passwordHash: string;
  role: Types.ObjectId;
  isActive: boolean;
  failedAttempts: number;
  lockUntil?: Date | null;
  isLocked: boolean;           // bloqueo manual/permanente (desbloquea el admin)
  isSuperAdmin: boolean;       // nunca se bloquea de forma permanente
  mustChangePassword: boolean;
  lastLogin?: Date;
  resetTokenHash?: string | null;
  resetTokenExpires?: Date | null;
  refreshTokenHash?: string | null;
}

export interface IUserMethods {
  comparePassword(plain: string): Promise<boolean>;
  isTemporarilyLocked(): boolean;
  registerFailedAttempt(): Promise<void>;
  resetAttempts(): Promise<void>;
}

export type UserDoc = HydratedDocument<IUser, IUserMethods>;

const userSchema = new Schema<IUser, {}, IUserMethods>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: Schema.Types.ObjectId, ref: 'Role', required: true },
    isActive: { type: Boolean, default: true },
    failedAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    isLocked: { type: Boolean, default: false },
    isSuperAdmin: { type: Boolean, default: false },
    mustChangePassword: { type: Boolean, default: false },
    lastLogin: Date,
    resetTokenHash: { type: String, select: false, default: null },
    resetTokenExpires: { type: Date, select: false, default: null },
    refreshTokenHash: { type: String, select: false, default: null },
  },
  { timestamps: true }
);

userSchema.statics.hashPassword = (plain: string) => bcrypt.hash(plain, 12);

userSchema.methods.comparePassword = function (plain: string) {
  return bcrypt.compare(plain, this.passwordHash);
};

userSchema.methods.isTemporarilyLocked = function () {
  return !!this.lockUntil && this.lockUntil.getTime() > Date.now();
};

userSchema.methods.registerFailedAttempt = async function () {
  this.failedAttempts += 1;
  if (this.failedAttempts >= env.maxLoginAttempts) {
    if (this.isSuperAdmin) {
      // El super admin nunca queda bloqueado de forma permanente:
      // solo un retraso corto y puede restablecer su contraseña.
      this.lockUntil = new Date(Date.now() + 60 * 1000);
    } else {
      this.isLocked = true; // lo desbloquea un administrador
    }
    this.failedAttempts = 0;
  }
  await this.save();
};

userSchema.methods.resetAttempts = async function () {
  this.failedAttempts = 0;
  this.lockUntil = null;
  this.lastLogin = new Date();
  await this.save();
};

export const User = model<IUser, any>('User', userSchema);