import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { IconComponent } from './icon';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  tone?: 'danger' | 'primary';
}

@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly state = signal<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);

  ask(options: ConfirmOptions): Promise<boolean> {
    this.state()?.resolve(false);
    return new Promise((resolve) => this.state.set({ ...options, resolve }));
  }

  answer(value: boolean) {
    const s = this.state();
    this.state.set(null);
    s?.resolve(value);
  }
}

@Component({
  selector: 'app-confirm',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'svc.state() && svc.answer(false)' },
  template: `
    @if (svc.state(); as s) {
      <div class="backdrop" (click)="svc.answer(false)">
        <div class="dlg card" role="alertdialog" aria-modal="true" aria-labelledby="cf-t" aria-describedby="cf-m" (click)="$event.stopPropagation()">
          <span [class]="'ico ' + (s.tone ?? 'primary')"><app-icon [name]="s.tone === 'danger' ? 'alert' : 'check'" [size]="22" /></span>
          <h3 id="cf-t">{{ s.title }}</h3>
          <p id="cf-m" class="muted">{{ s.message }}</p>
          <div class="row">
            <button class="btn btn-ghost" type="button" (click)="svc.answer(false)">Cancelar</button>
            <button [class]="'btn ' + (s.tone === 'danger' ? 'btn-danger' : 'btn-primary')" type="button" (click)="svc.answer(true)">
              {{ s.confirmText ?? 'Confirmar' }}</button>
          </div>
        </div>
      </div>
    }`,
  styles: [`
    .backdrop { position: fixed; inset: 0; z-index: 80; background: rgba(0,0,0,.6); display: grid; place-items: center; padding: 20px; animation: fadeUp .15s ease; }
    .dlg { width: 100%; max-width: 420px; text-align: center; display: grid; justify-items: center; gap: 8px; }
    .ico { width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; }
    .ico.primary { background: var(--primary-soft); color: var(--primary); }
    .ico.danger { background: var(--danger-soft); color: var(--danger); }
    p { margin: 0 0 8px; }
    .row { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
    .btn-danger { background: var(--danger); color: #fff; }
  `],
})
export class ConfirmHost {
  svc = inject(ConfirmService);
}