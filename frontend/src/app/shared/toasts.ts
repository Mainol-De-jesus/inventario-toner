import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from '../core/toast.service';
import { IconComponent } from './icon';

@Component({
  selector: 'app-toasts',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack" aria-live="polite">
      @for (t of toast.items(); track t.id) {
        <div [class]="'toast ' + t.type" role="status">
          <app-icon [name]="t.type === 'success' ? 'check' : 'alert'" [size]="18" />
          <span>{{ t.text }}</span>
          <button (click)="toast.dismiss(t.id)" aria-label="Cerrar"><app-icon name="x" [size]="14" /></button>
        </div>
      }
    </div>`,
  styles: [`
    .stack { position: fixed; right: 20px; bottom: 20px; display: grid; gap: 10px; z-index: 100; max-width: min(380px, calc(100vw - 40px)); }
    .toast { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 12px; background: var(--surface);
      border: 1px solid var(--border); box-shadow: var(--shadow); animation: fadeUp .25s ease; font-size: 13px; }
    .toast span { flex: 1; }
    .toast.success { border-left: 4px solid var(--success); }
    .toast.error { border-left: 4px solid var(--danger); }
    .toast.info { border-left: 4px solid var(--info); }
    button { background: none; border: 0; color: var(--text-3); cursor: pointer; display: flex; }
  `],
})
export class Toasts {
  toast = inject(ToastService);
}