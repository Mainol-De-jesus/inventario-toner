import { Request, Response, NextFunction } from 'express';
import qs from 'qs';

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);

/** Elimina operadores de MongoDB ($where, $ne...) y claves peligrosas, de forma recursiva y en el mismo objeto. */
export function cleanObject(value: unknown): void {
  if (Array.isArray(value)) {
    value.forEach(cleanObject);
    return;
  }
  if (!isObject(value)) return;

  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.') || FORBIDDEN.has(key)) {
      delete value[key];
    } else {
      cleanObject(value[key]);
    }
  }
}

/** Parser de query string que sanitiza (Express 5 no permite reasignar req.query). */
export const safeQueryParser = (str: string) => {
  const parsed = qs.parse(str, { depth: 3, arrayLimit: 20, parameterLimit: 50 });
  cleanObject(parsed);
  return parsed;
};

/** Sanitiza el body; los parámetros de ruta aún no están disponibles en un middleware global. */
export function sanitizeInput(req: Request, _res: Response, next: NextFunction) {
  cleanObject(req.body);
  next();
}