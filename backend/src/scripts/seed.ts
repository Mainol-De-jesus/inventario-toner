import mongoose from 'mongoose';
import { connectDB } from '../config/db';
import { Role } from '../models/Role';
import { User } from '../models/User';
import { DEFAULT_ROLES } from '../config/permissions';

(async () => {
  await connectDB();

  for (const r of DEFAULT_ROLES) {
    if (r.name === 'ADMIN') {
      // ADMIN siempre tiene todos los permisos (incluidos los nuevos)
      await Role.updateOne(
        { name: 'ADMIN' },
        { $set: { description: r.description, permissions: r.permissions, isSystem: true } },
        { upsert: true }
      );
    } else {
      // Los demás roles del sistema se crean una vez; después se editan desde la interfaz
      await Role.updateOne(
        { name: r.name },
        { $setOnInsert: { description: r.description, permissions: r.permissions }, $set: { isSystem: true } },
        { upsert: true }
      );
    }
  }
  console.log('Roles listos:', DEFAULT_ROLES.map((r) => r.name).join(', '));

  const email = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!email || !password) throw new Error('Define ADMIN_EMAIL y ADMIN_PASSWORD en el .env');

  const adminRole = await Role.findOne({ name: 'ADMIN' });
  if (!adminRole) throw new Error('No se pudo crear o encontrar el rol ADMIN');
  if (!(await User.findOne({ email }))) {
    await User.create({
      name: process.env.ADMIN_NAME ?? 'Administrador',
      email,
      passwordHash: await User.hashPassword(password),
      role: adminRole._id,
      isSuperAdmin: true,
    });
    console.log('Administrador creado:', email);
  } else {
    console.log('El administrador ya existe:', email);
  }

  await mongoose.disconnect();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});