import { Request, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { Role } from '../models/Role';
import { User } from '../models/User';
import { HttpError } from '../utils/httpError';
import { PERMISSION_GROUPS, missingDependencies } from '../config/permissions';

const isAdmin = (req: Request) => req.user.role?.name === 'ADMIN';
const mine = (req: Request): string[] => [...(req.user.role?.permissions ?? [])];

/** Dependencias coherentes y, si no eres ADMIN, solo puedes otorgar lo que ya tienes. */
function assertGrantable(req: Request, next: string[], current: string[] = []) {
  const missing = missingDependencies(next);
  if (missing.length) throw new HttpError(400, `Faltan permisos requeridos: ${missing.join(', ')}`);
  if (!isAdmin(req)) {
    const have = mine(req);
    const added = next.filter((p) => !current.includes(p));
    if (added.some((p) => !have.includes(p))) throw new HttpError(403, 'No puedes otorgar permisos que tu rol no tiene');
  }
}

export function getPermissionCatalog(_req: Request, res: Response) {
  res.json(PERMISSION_GROUPS);
}

export async function listRoles(_req: Request, res: Response) {
  const roles = await Role.aggregate([
    {
      $lookup: {
        from: 'users',
        let: { id: '$_id' },
        pipeline: [{ $match: { $expr: { $eq: ['$role', '$$id'] } } }, { $count: 'n' }],
        as: 'c',
      },
    },
    {
      $project: {
        name: 1, description: 1, permissions: 1,
        isSystem: { $ifNull: ['$isSystem', false] },
        userCount: { $ifNull: [{ $first: '$c.n' }, 0] },
      },
    },
    { $sort: { name: 1 } },
  ]);
  res.json(roles);
}

export async function createRole(req: Request, res: Response) {
  const { name, description } = req.body;
  const permissions = [...new Set<string>(req.body.permissions)];
  assertGrantable(req, permissions);

  const role = await Role.create({ name, description, permissions, isSystem: false });
  res.locals.audit = { action: 'ROLE_CREATED', entity: 'role', entityId: String(role._id), meta: { name: role.name } };
  res.status(201).json({ ...role.toObject(), userCount: 0 });
}

export async function updateRole(req: Request, res: Response) {
  const id = String(req.params.id);
  if (!isValidObjectId(id)) throw new HttpError(400, 'ID inválido');

  const role = await Role.findById(id);
  if (!role) throw new HttpError(404, 'Rol no encontrado');
  if (role.name === 'ADMIN') throw new HttpError(403, 'El rol ADMIN siempre tiene todos los permisos y no se puede modificar');
  if (!isAdmin(req) && String(req.user.role._id) === id) throw new HttpError(403, 'No puedes editar tu propio rol');

  const before = [...role.permissions];
  if (req.body.permissions) {
    const next = [...new Set<string>(req.body.permissions)];
    assertGrantable(req, next, before);
    role.permissions = next;
  }
  if (req.body.description !== undefined) role.description = req.body.description;
  await role.save();

  res.locals.audit = {
    action: 'ROLE_UPDATED', entity: 'role', entityId: id,
    meta: {
      name: role.name,
      added: role.permissions.filter((p) => !before.includes(p)),
      removed: before.filter((p) => !role.permissions.includes(p)),
    },
  };
  res.json(role);
}

export async function deleteRole(req: Request, res: Response) {
  const id = String(req.params.id);
  if (!isValidObjectId(id)) throw new HttpError(400, 'ID inválido');

  const role = await Role.findById(id);
  if (!role) throw new HttpError(404, 'Rol no encontrado');
  if (role.isSystem) throw new HttpError(409, 'Los roles del sistema no se pueden eliminar');

  const users = await User.countDocuments({ role: id });
  if (users) throw new HttpError(409, `Hay ${users} usuario(s) con este rol. Reasígnalos antes de eliminarlo.`);

  await role.deleteOne();
  res.locals.audit = { action: 'ROLE_DELETED', entity: 'role', entityId: id, meta: { name: role.name } };
  res.json({ message: 'Rol eliminado' });
}