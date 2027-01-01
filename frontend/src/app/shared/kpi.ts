import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent, IconName } from './icon';

@Component({
  selector: 'app-kpi',
  imports: [RouterLink, IconComponent, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="kpi" [routerLink]="link()" [queryParams]="query()">
      <span [class]="'ico ' + tone()"><app-icon [name]="icon()" [size]="20" /></span>
      <div>
        <small>{{ label() }}</small>
        <strong>{{ value() | number }}</strong>
        @if (hint()) { <em>{{ hint() }}</em> }
      </div>
    </a>`,
  styles: [`
    :host { display: block; }
    .kpi { display: flex; align-items: center; gap: 14px; padding: 16px 18px; background: var(--surface);
      border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow);
      transition: transform .2s, border-color .2s; height: 100%; }
    .kpi:hover { transform: translateY(-3px); border-color: var(--primary); }
    .ico { width: 46px; height: 46px; border-radius: 13px; display: grid; place-items: center; flex: none; }
    .primary { background: var(--primary-soft); color: var(--primary); }
    .success { background: var(--success-soft); color: var(--success); }
    .warn { background: var(--warn-soft); color: var(--warn); }
    .danger { background: var(--danger-soft); color: var(--danger); }
    .info { background: var(--info-soft); color: var(--info); }
    small { display: block; color: var(--text-2); font-size: 12px; font-weight: 500; }
    strong { display: block; font-size: 26px; line-height: 1.15; letter-spacing: -.02em; }
    em { font-style: normal; font-size: 12px; color: var(--text-3); }
  `],
})
export class KpiComponent {
  label = input.required<string>();
  value = input.required<number>();
  icon = input.required<IconName>();
  tone = input<'primary' | 'success' | 'warn' | 'danger' | 'info'>('primary');
  link = input('/dashboard');
  query = input<Record<string, string>>({});
  hint = input('');
}