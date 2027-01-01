import mongoose from 'mongoose';
import { connectDB } from '../config/db';
import { User } from '../models/User';
import { AuditLog } from '../models/AuditLog';
import { passwordRule } from '../validators/auth.validator';

(async () => {
  const [emailArg, newPassword] = process.argv.slice(2);
  if (!emailArg || !newPassword) {
    console.log('Uso: npm run reset-admin -- "correo" "NuevaClave"');
    process.exit(1);
  }
  const check = passwordRule.safeParse(newPassword);
  if (!check.success) {
    console.error('Contraseña débil:', check.error.issues.map((i) => i.message).join(', '));
    process.exit(1);
  }

  await connectDB();
  const email = emailArg.trim().toLowerCase();
  const result = await User.updateOne(
    { email, isSuperAdmin: true },
    {
      passwordHash: await User.hashPassword(newPassword),
      isLocked: false,
      isActive: true,
      failedAttempts: 0,
      lockUntil: null,
      refreshTokenHash: null,
    }
  );

  if (!result.matchedCount) throw new Error('No existe un administrador principal con ese correo.');

  await AuditLog.create({ email, action: 'ADMIN_PASSWORD_RESET_CLI', entity: 'user' });
  console.log('Contraseña restablecida y cuenta desbloqueada.');
  await mongoose.disconnect();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});