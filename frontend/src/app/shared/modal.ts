import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { IconComponent } from './icon';

@Component({
  selector: 'app-modal',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="modal card" role="dialog" aria-modal="true" [attr.aria-label]="title()" [style.max-width.px]="width()" (click)="$event.stopPropagation()">
        <header>
          <h3>{{ title() }}</h3>
          <button class="x" type="button" (click)="closed.emit()" aria-label="Cerrar"><app-icon name="x" /></button>
        </header>
        <ng-content />
      </div>
    </div>`,
  styles: [`
    .backdrop { position: fixed; inset: 0; z-index: 60; background: rgba(0,0,0,.6); display: grid; place-items: center; padding: 20px; animation: fadeUp .2s ease; }
    .modal { width: 100%; max-height: calc(100vh - 40px); overflow: auto; }
    header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
    .x { background: none; border: 0; color: var(--text-2); cursor: pointer; padding: 6px; border-radius: 8px; display: flex; }
    .x:hover { background: var(--surface-2); }
  `],
})
export class Modal {
  title = input.required<string>();
  width = input(640);
  closed = output<void>();
}