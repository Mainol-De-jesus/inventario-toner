import { Injectable, signal } from '@angular/core';

export interface Toast {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly items = signal<Toast[]>([]);
  private n = 0;

  show(type: Toast['type'], text: string, ms = 4500) {
    const id = ++this.n;
    this.items.update((l) => [...l, { id, type, text }]);
    setTimeout(() => this.dismiss(id), ms);
  }
  success(t: string) { this.show('success', t); }
  error(t: string) { this.show('error', t, 6500); }
  info(t: string) { this.show('info', t); }
  dismiss(id: number) { this.items.update((l) => l.filter((x) => x.id !== id)); }
}