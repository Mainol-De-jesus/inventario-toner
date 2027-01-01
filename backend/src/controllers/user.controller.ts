import { Request, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { User } from '../models/User';
import { Role } from '../models/Role';
import { HttpError } from '../utils/httpError';
import { asString, escapeRegex, pagination } from '../utils/query';

const POP = { path: 'role', select: 'name' };
const isAdmin = (req: Request) => req.user.role?.name === 'ADMIN';

function assertCanManage(req: Request, target: any) {
  if (target.isSuperAdmin && !req.user.isSuperAdmin) {
    throw new HttpError(403, 'Solo el administrador principal puede gestionar esa cuenta');
  }
  if (target.role?.name === 'ADMIN' && !isAdmin(req)) {
    throw new HttpError(403, 'Solo un administrador puede gestionar cuentas de administrador');
  }
}

function assertCanAssign(req: Request, role: any) {
  if (isAdmin(req)) return;
  const have: string[] = req.user.role?.permissions ?? [];
  if (role.name === 'ADMIN' || role.permissions.some((p: string) => !have.includes(p))) {
    throw new HttpError(403, 'No puedes asignar un rol con más permisos que el tuyo');
  }
}

async function loadTarget(id: string) {
  if (!isValidObjectId(id)) throw new HttpError(400, 'ID inválido');
  const user = await User.findById(id).populate('role');
  if (!user) throw new HttpError(404, 'Usuario no encontrado');
  return user;
}

export async function listUsers(req: Request, res: Response) {
  const { page, limit, skip } = pagination(req.query, 20, 100);
  const filter: Record<string, any> = {};

  const search = asString(req.query.search).trim().slice(0, 60);
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: rx }, { email: rx }];
  }

  const role = asString(req.query.role);
  if (role) {
    if (!isValidObjectId(role)) throw new HttpError(400, 'role inválido');
    filter.role = role;
  }

  const status = asString(req.query.status) || (asString(req.query.locked) === 'true' ? 'locked' : '');
  if (status === 'active') Object.assign(filter, { isActive: true, isLocked: false });
  else if (status === 'inactive') filter.isActive = false;
  else if (status === 'locked') filter.isLocked = true;

  const [items, total] = await Promise.all([
    User.find(filter).populate(POP).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  res.json({ items, total, page, limit });
}

export async function createUser(req: Request, res: Response) {
  const { name, email, password, role } = req.body;
  const roleDoc = await Role.findById(role);
  if (!roleDoc) throw new HttpError(400, 'Rol inválido');
  assertCanAssign(req, roleDoc);

  const created = await User.create({
    name, email, role: roleDoc._id,
    passwordHash: await User.hashPassword(password),
    mustChangePassword: true, // la contraseña inicial es temporal
  });

  res.locals.audit = { action: 'USER_CREATED', entity: 'user', entityId: String(created._id), meta: { email, role: roleDoc.name } };
  res.status(201).json(await User.findById(created._id).populate(POP));
}

export async function updateUser(req: Request, res: Response) {
  const target = await loadTarget(String(req.params.id));
  assertCanManage(req, target);

  const { name, role, isActive } = req.body;
  const self = String(target._id) === String(req.user._id);
  const oldRole = (target.role as any)?.name;
  const roleChanged = role !== undefined && String(role) !== String((target.role as any)?._id);

  if (target.isSuperAdmin && (roleChanged || isActive === false)) {
    throw new HttpError(403, 'El administrador principal no puede desactivarse ni cambiar de rol');
  }
  if (self && roleChanged) throw new HttpError(403, 'No puedes cambiar tu propio rol');
  if (self && isActive === false) throw new HttpError(400, 'No puedes desactivar tu propia cuenta');

  let newRoleName: string | undefined;
  if (roleChanged) {
    const newRole = await Role.findById(role);
    if (!newRole) throw new HttpError(400, 'Rol inválido');
    assertCanAssign(req, newRole);
    target.role = newRole._id;
    newRoleName = newRole.name;
  }
  if (name !== undefined) target.name = name;
  if (isActive !== undefined) {
    target.isActive = isActive;
    if (!isActive) target.refreshTokenHash = null; // cierra su sesión
  }
  await target.save();

  res.locals.audit = {
    action: 'USER_UPDATED', entity: 'user', entityId: String(target._id),
    meta: { fields: Object.keys(req.body), ...(roleChanged ? { role: { from: oldRole, to: newRoleName } } : {}) },
  };
  res.json(await User.findById(target._id).populate(POP));
}

export async function unlockUser(req: Request, res: Response) {
  const target = await loadTarget(String(req.params.id));
  assertCanManage(req, target);

  target.isLocked = false;
  target.failedAttempts = 0;
  target.lockUntil = null;
  await target.save();

  res.locals.audit = { action: 'USER_UNLOCKED', entity: 'user', entityId: String(target._id) };
  res.json({ message: 'Usuario desbloqueado' });
}

export async function adminResetPassword(req: Request, res: Response) {
  const target = await loadTarget(String(req.params.id));
  assertCanManage(req, target);
  if (String(target._id) === String(req.user._id)) {
    throw new HttpError(400, 'Para cambiar tu contraseña usa «Mi perfil»');
  }

  target.passwordHash = await User.hashPassword(req.body.newPassword);
  target.mustChangePassword = true;
  target.refreshTokenHash = null;
  target.failedAttempts = 0;
  target.lockUntil = null;
  await target.save();

  res.locals.audit = { action: 'USER_PASSWORD_RESET_BY_ADMIN', entity: 'user', entityId: String(target._id) };
  res.json({ message: 'Contraseña restablecida. Deberá cambiarla al iniciar sesión.' });
}