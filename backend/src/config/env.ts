import dotenv from 'dotenv';
dotenv.config();

const required = (key: string): string => {
  const v = process.env[key];
  if (!v) throw new Error(`Falta la variable de entorno: ${key}`);
  return v;
};

export const env = {
  port: Number(process.env.PORT ?? 3000),
  mongoUri: required('MONGO_URI'),
  accessSecret: required('JWT_ACCESS_SECRET'),
  refreshSecret: required('JWT_REFRESH_SECRET'),
  accessExpires: process.env.JWT_ACCESS_EXPIRES ?? '15m',
  refreshExpires: process.env.JWT_REFRESH_EXPIRES ?? '7d',
  clientUrl: required('CLIENT_URL'),
  maxLoginAttempts: Number(process.env.MAX_LOGIN_ATTEMPTS ?? 5),
  lockTimeMinutes: Number(process.env.LOCK_TIME_MINUTES ?? 30),
  isProd: process.env.NODE_ENV === 'production',
};