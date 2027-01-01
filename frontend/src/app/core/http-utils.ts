/** Extrae un mensaje legible de un error HTTP del backend. */

import { HttpParams } from '@angular/common/http';

export function errMsg(e: any): string {
  const body = e?.error;
  if (body?.errors?.length) return body.errors[0].message;
  if (body?.message) return body.message;
  return e?.status === 0 ? 'No hay conexión con el servidor' : 'Ocurrió un error inesperado';
}

/** Construye HttpParams ignorando valores vacíos. */
export function toParams(q: object): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== '') p = p.set(k, String(v));
  return p;
}