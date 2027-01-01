import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { IconComponent } from './icon';

@Component({
  selector: 'app-pager',
  imports: [IconComponent, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (total() > 0) {
      <footer>
        <span class="muted">
          @if (pages() > 1) { Página {{ page() }} de {{ pages() }} · }{{ total() | number }} registro(s)
        </span>
        @if (pages() > 1) {
          <div>
            <button class="btn btn-ghost icon-btn" type="button" (click)="pageChange.emit(page() - 1)" [disabled]="page() <= 1" aria-label="Página anterior"><app-icon name="chevL" [size]="16" /></button>
            <button class="btn btn-ghost icon-btn" type="button" (click)="pageChange.emit(page() + 1)" [disabled]="page() >= pages()" aria-label="Página siguiente"><app-icon name="chevR" [size]="16" /></button>
          </div>
        }
      </footer>
    }`,
  styles: [`
    footer { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-top: 1px solid var(--border); }
    div { display: flex; gap: 8px; }
  `],
})
export class Pager {
  page = input.required<number>();
  total = input.required<number>();
  limit = input.required<number>();
  pageChange = output<number>();
  pages = computed(() => Math.max(1, Math.ceil(this.total() / this.limit())));
}