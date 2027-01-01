export const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,72}$/;

export function strength(v: string): number {
  let score = 0;
  if (v.length >= 8) score++;
  if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score++;
  if (/\d/.test(v)) score++;
  if (/[^A-Za-z0-9]/.test(v)) score++;
  return score;
}

/** Genera contraseñas con crypto y evita caracteres ambiguos. */
export function genPassword(len = 12): string {
  if (!Number.isInteger(len) || len < 4 || len > 72) throw new RangeError('La longitud debe estar entre 4 y 72');
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const symbols = '#$%&*+-=?@';
  const randomIndex = (max: number): number => {
    const values = new Uint32Array(1);
    const limit = Math.floor(0x1_0000_0000 / max) * max;
    do crypto.getRandomValues(values); while (values[0]! >= limit);
    return values[0]! % max;
  };
  const pick = (chars: string) => chars[randomIndex(chars.length)]!;
  const chars = [pick(lower), pick(upper), pick(digits), pick(symbols)];
  const all = lower + upper + digits + symbols;
  while (chars.length < len) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join('');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
