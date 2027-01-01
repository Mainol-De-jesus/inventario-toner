export function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'ahora';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return `hace ${Math.floor(s / 86400)} d`;
}

export function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
}

/** '2026-11-08' -> '08/11' */
export const shortDay = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;


const YMD = /^\d{4}-\d{2}-\d{2}$/;
/** Devuelve la fecha si es 'YYYY-MM-DD' válida; si no, ''. */
export const validYmd = (s: string | null | undefined) =>
  s && YMD.test(s) && !isNaN(new Date(`${s}T00:00:00`).getTime()) ? s : '';
export const todayYmd = () => new Date().toLocaleDateString('en-CA');
export const startOfDayIso = (ymd: string) => new Date(`${ymd}T00:00:00`).toISOString();
export const endOfDayIso = (ymd: string) => new Date(`${ymd}T23:59:59.999`).toISOString();
export function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString('en-CA');
}