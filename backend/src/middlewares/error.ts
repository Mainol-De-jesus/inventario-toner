import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../utils/httpError';

export function notFound(_req: Request, res: Response) {
  res.status(404).json({ message: 'Ruta no encontrada' });
}

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ message: err.message });

  if (err instanceof ZodError) {
    return res.status(400).json({
      message: 'Datos inválidos',
      errors: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    });
  }
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ message: 'JSON inválido' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ message: 'Solicitud demasiado grande' });
  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern ?? {})[0] ?? 'registro';
    return res.status(409).json({ message: `Ya existe un registro con ese valor (${field})` });
  }

  console.error(err);
  res.status(500).json({ message: 'Error interno del servidor' });
}