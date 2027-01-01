import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { ThemeService } from '../core/theme.service';
import { IconComponent, IconName } from '../shared/icon';

interface NavItem { label: string; icon: IconName; link: string; perms?: string[]; }

const NAV: { title: string; items: NavItem[] }[] = [
  { title: 'General', items: [{ label: 'Dashboard', icon: 'grid', link: '/dashboard' }] },
  {
    title: 'Operación',
    items: [
      { label: 'Escáner', icon: 'scan', link: '/scan', perms: ['movement:in', 'movement:out', 'movement:adjust'] },
      { label: 'Productos', icon: 'box', link: '/products', perms: ['product:read'] },
      { label: 'Movimientos', icon: 'swap', link: '/movements', perms: ['movement:read'] },
      { label: 'Catálogo', icon: 'tag', link: '/catalog', perms: ['brand:read', 'category:read'] },
    ],
  },
  {
    title: 'Administración',
    items: [
      { label: 'Usuarios', icon: 'users', link: '/users', perms: ['user:read'] },
      { label: 'Roles', icon: 'shield', link: '/roles', perms: ['role:read'] },
      { label: 'Auditoría', icon: 'clock', link: '/audit', perms: ['audit:read'] },
    ],
  },
];

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="layout">
      <aside class="sidebar" [class.open]="open()">
        <a class="brand" routerLink="/dashboard">
          <span class="logo"><app-icon name="box" [size]="20" /></span>
          <div><strong>Inventario TI</strong><small>Control de suministros</small></div>
        </a>

        <nav>
          @for (g of nav(); track g.title) {
            <p class="group">{{ g.title }}</p>
            @for (i of g.items; track i.link) {
              <a [routerLink]="i.link" routerLinkActive="active" (click)="open.set(false)">
                <app-icon [name]="i.icon" [size]="18" /><span>{{ i.label }}</span>
              </a>
            }
          }
        </nav>

        <div class="foot">
          <a class="me" routerLink="/profile" (click)="open.set(false)" title="Mi perfil">
            <span class="avatar">{{ initials() }}</span>
            <div><strong>{{ auth.user()?.name }}</strong><small>{{ auth.roleLabel() }}</small></div>
          </a>
          <button class="out" (click)="auth.logout()" aria-label="Cerrar sesión"><app-icon name="logout" [size]="18" /></button>
        </div>
      </aside>

      @if (open()) { <div class="scrim" (click)="open.set(false)"></div> }

      <div class="main">
        <header class="topbar">
          <button class="btn btn-ghost icon-btn menu-btn" (click)="open.set(true)" aria-label="Menú"><app-icon name="menu" /></button>
          <span class="grow"></span>
          <button class="btn btn-ghost icon-btn" (click)="theme.toggle()" aria-label="Cambiar tema">
            <app-icon [name]="theme.mode() === 'dark' ? 'sun' : 'moon'" />
          </button>
        </header>
        <main class="content"><router-outlet /></main>
      </div>
    </div>`,
  styles: [`
    .layout { display: grid; grid-template-columns: 256px 1fr; min-height: 100vh; }
    .sidebar { position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column; gap: 8px; padding: 18px 14px;
      background: var(--surface); border-right: 1px solid var(--border); overflow-y: auto; z-index: 30; }
    .brand { display: flex; align-items: center; gap: 12px; padding: 6px 8px 18px; }
    .brand small { display: block; color: var(--text-3); font-size: 11px; }
    .logo { width: 38px; height: 38px; border-radius: 12px; background: var(--grad); color: #fff; display: grid; place-items: center; box-shadow: 0 10px 20px -10px var(--primary); }
    nav { display: grid; gap: 4px; flex: 1; align-content: start; }
    .group { margin: 14px 10px 4px; font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--text-3); }
    nav a { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 12px; color: var(--text-2); font-weight: 500; transition: background .2s, color .2s, transform .15s; }
    nav a:hover { background: var(--surface-2); color: var(--text); transform: translateX(2px); }
    nav a.active { background: var(--primary-soft); color: var(--primary); font-weight: 600; }
    .foot { display: flex; align-items: center; gap: 8px; padding: 12px; margin-top: 8px; background: var(--surface-2); border-radius: 14px; }
    .me { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; }
    .me div { min-width: 0; } .me strong { display: block; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .me small { color: var(--text-3); font-size: 11px; }
    .avatar { width: 36px; height: 36px; border-radius: 50%; background: var(--grad); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 13px; flex: none; }
    .out { background: none; border: 0; color: var(--text-2); cursor: pointer; padding: 8px; border-radius: 10px; display: flex; }
    .out:hover { background: var(--danger-soft); color: var(--danger); }
    .main { min-width: 0; display: flex; flex-direction: column; }
    .topbar { display: flex; align-items: center; gap: 10px; padding: 14px 28px; position: sticky; top: 0; z-index: 10;
      background: color-mix(in srgb, var(--bg) 82%, transparent); backdrop-filter: blur(12px); }
    .grow { flex: 1; }
    .content { padding: 8px 28px 40px; max-width: 1500px; width: 100%; margin: 0 auto; }
    .menu-btn { display: none; }
    @media (max-width: 900px) {
      .layout { grid-template-columns: 1fr; }
      .sidebar { position: fixed; inset: 0 auto 0 0; width: 270px; transform: translateX(-100%); transition: transform .25s; }
      .sidebar.open { transform: none; }
      .scrim { position: fixed; inset: 0; background: rgba(0, 0, 0, .55); z-index: 20; }
      .menu-btn { display: inline-flex; }
      .topbar, .content { padding-left: 16px; padding-right: 16px; }
    }
  `],
})
export class Shell {
  auth = inject(AuthService);
  theme = inject(ThemeService);
  open = signal(false);

  nav = computed(() => {
    if (this.auth.user()?.mustChangePassword) return [];
    return NAV.map((g) => ({ ...g, items: g.items.filter((i) => this.auth.hasAny(...(i.perms ?? []))) })).filter((g) => g.items.length);
  });
  initials = computed(() =>
    (this.auth.user()?.name ?? '?').split(' ').slice(0, 2).map((p) => p[0]).join('').toUpperCase()
  );
}