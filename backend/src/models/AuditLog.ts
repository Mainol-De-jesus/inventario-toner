import { Schema, model, Types } from 'mongoose';

const auditSchema = new Schema(
  {
    user: { type: Types.ObjectId, ref: 'User', default: null },
    email: String,
    action: { type: String, required: true },   // LOGIN_OK, LOGIN_FAIL, USER_UNLOCK, MOVEMENT_IN...
    entity: String,
    entityId: String,
    method: String,
    path: String,
    status: Number,
    ip: String,
    userAgent: String,
    meta: Schema.Types.Mixed,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

auditSchema.index({ createdAt: -1 });
auditSchema.index({ user: 1, createdAt: -1 });
auditSchema.index({ action: 1, createdAt: -1 });

export const AuditLog = model('AuditLog', auditSchema);