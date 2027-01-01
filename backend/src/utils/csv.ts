import { Response } from 'express';

export const TZ = 'America/Santo_Domingo';
export type CsvValue = string | number | boolean | Date | null | undefined;

/** "2026-11-08 14:30:12" en hora local de RD. */
export function fmtDate(d?: Date | string | number | null): string {
  if (!d) return '';
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(new Date(d));
}

const cell = (v: CsvValue): string => {
  if (v === null || v === undefined) return '';
  let s = v instanceof Date ? fmtDate(v) : String(v);
  // Evita inyección de fórmulas al abrir en Excel (=, +, -, @)
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const toCsv = (headers: string[], rows: CsvValue[][]) =>
  '\uFEFF' + [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n'); // BOM: Excel respeta los acentos

export function sendCsv(res: Response, name: string, csv: string) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}-${day}.csv"`);
  res.send(csv);
}

export const EXPORT_LIMIT = 10_000;