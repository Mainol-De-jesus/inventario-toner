import jwt from 'jsonwebtoken';
import type { SignOptions, JwtPayload } from 'jsonwebtoken';
import { env } from '../config/env';

export const signAccess = (userId: string) =>
  jwt.sign({ sub: userId }, env.accessSecret, {
    expiresIn: env.accessExpires as NonNullable<SignOptions['expiresIn']>,
    algorithm: 'HS256',
  });

export const signRefresh = (userId: string) =>
  jwt.sign({ sub: userId }, env.refreshSecret, {
    expiresIn: env.refreshExpires as NonNullable<SignOptions['expiresIn']>,
    algorithm: 'HS256',
  });

export const verifyAccess = (token: string) =>
  jwt.verify(token, env.accessSecret, { algorithms: ['HS256'] }) as JwtPayload;

export const verifyRefresh = (token: string) =>
  jwt.verify(token, env.refreshSecret, { algorithms: ['HS256'] }) as JwtPayload;