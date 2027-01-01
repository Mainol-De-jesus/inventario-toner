import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IconComponent } from './icon';

const STYLES = `
  .ph { display: grid; justify-items: center; gap: 10px; padding: 64px 20px; text-align: center; animation: fadeUp .3s ease; }
  .ico { width: 64px; height: 64px; border-radius: 18px; display: grid; place-items: center; background: var(--primary-soft); color: var(--primary); }
  p { margin: 0 0 8px; }
`;

@Component({
  selector: 'app-placeholder',
  imports: [IconComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card ph">
      <span class="ico"><app-icon name="activity" [size]="28" /></span>
      <h2>{{ title }}</h2>
      <p class="muted">Este módulo se construye en los siguientes pasos.</p>
      <a routerLink="/dashboard" class="btn btn-ghost">Volver al dashboard</a>
    </section>`,
  styles: [STYLES],
})
export class Placeholder {
  title: string = inject(ActivatedRoute).snapshot.data['title'] ?? 'Módulo';
}

@Component({
  selector: 'app-forbidden',
  imports: [IconComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card ph">
      <span class="ico"><app-icon name="lock" [size]="28" /></span>
      <h2>Sin permiso</h2>
      <p class="muted">Tu rol no tiene acceso a esta sección. Si lo necesitas, solicítalo al administrador.</p>
      <a routerLink="/dashboard" class="btn btn-ghost">Volver al dashboard</a>
    </section>`,
  styles: [STYLES],
})
export class Forbidden {}