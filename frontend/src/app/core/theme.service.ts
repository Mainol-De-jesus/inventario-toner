import { Injectable, signal } from '@angular/core';

type Mode = 'dark' | 'light';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly mode = signal<Mode>(this.initial());

  constructor() {
    document.documentElement.dataset['theme'] = this.mode();
  }

  toggle() {
    this.set(this.mode() === 'dark' ? 'light' : 'dark');
  }

  set(m: Mode) {
    document.documentElement.dataset['theme'] = m; // primero el DOM, luego la señal (los gráficos leen los colores)
    this.mode.set(m);
    try { localStorage.setItem('theme', m); } catch { /* sin almacenamiento */ }
  }

  private initial(): Mode {
    try {
      const s = localStorage.getItem('theme');
      if (s === 'dark' || s === 'light') return s;
    } catch { /* ignorar */ }
    return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
}