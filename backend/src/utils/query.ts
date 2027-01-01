export const asString = (v: unknown) => (typeof v === 'string' ? v : '');

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function pagination(q: Record<string, unknown>, defLimit = 20, maxLimit = 100) {
  const page = Math.max(1, Math.floor(Number(q.page)) || 1);
  const limit = Math.min(maxLimit, Math.max(1, Math.floor(Number(q.limit)) || defLimit));
  return { page, limit, skip: (page - 1) * limit };
}

/** Rango de fechas ISO ?from=&to= (valores inválidos se ignoran). */
export function dateRange(q: Record<string, unknown>) {
  const range: Record<string, Date> = {};
  const from = asString(q.from);
  const to = asString(q.to);
  if (from && !isNaN(new Date(from).getTime())) range.$gte = new Date(from);
  if (to && !isNaN(new Date(to).getTime())) range.$lte = new Date(to);
  return Object.keys(range).length ? range : undefined;
}