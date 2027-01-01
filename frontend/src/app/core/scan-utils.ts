/** UUID con respaldo para contextos no seguros (http en red local). */
export const uuid = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

let ctx: AudioContext | undefined;
export function tone(kind: 'ok' | 'error' | 'done') {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const dur = kind === 'error' ? 0.3 : 0.12;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = kind === 'error' ? 200 : kind === 'done' ? 1200 : 880;
    g.gain.setValueAtTime(0.001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur + 0.02);
  } catch { /* sin audio disponible */ }
}

const DEPT_KEY = 'inv.departments';
export function loadDepartments(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(DEPT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((s) => typeof s === 'string').slice(0, 12) : [];
  } catch { return []; }
}
export function rememberDepartment(name: string): string[] {
  const n = name.trim();
  if (!n) return loadDepartments();
  const list = [n, ...loadDepartments().filter((d) => d.toLowerCase() !== n.toLowerCase())].slice(0, 12);
  try { localStorage.setItem(DEPT_KEY, JSON.stringify(list)); } catch { /* ignorar */ }
  return list;
}

export const readSoundPref = () => {
  try { return localStorage.getItem('inv.sound') !== 'off'; } catch { return true; }
};
export const saveSoundPref = (on: boolean) => {
  try { localStorage.setItem('inv.sound', on ? 'on' : 'off'); } catch { /* ignorar */ }
};