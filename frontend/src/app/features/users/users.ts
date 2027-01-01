import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { errMsg } from '../../core/http-utils';
import { Page } from '../../core/inventory.models';
import { ROLE_LABELS } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { RoleRow, RolesApi, UserRow, UsersApi } from '../../core/users.api';
import { ConfirmService } from '../../shared/confirm';
import { IconComponent } from '../../shared/icon';
import { Pager } from '../../shared/pager';
import { ResetDialog, UserForm } from './user-dialogs';

const OID = /^[a-f\d]{24}$/i;
const TABS = [
  { v: '', l: 'Todos' },
  { v: 'active', l: 'Activos' },
  { v: 'inactive', l: 'Inactivos' },
  { v: 'locked', l: 'Bloqueados' },
];

@Component({
  selector: 'app-users',
  imports: [DatePipe, RouterLink, IconComponent, Pager, UserForm, ResetDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-head">
        <div><h1>Usuarios</h1><p class="muted">Cuentas, roles y estado de acceso.</p></div>
        @if (canCreate) {
          <button class="btn btn-primary" type="button" (click)="editing.set('new')"><app-icon name="plus" [size]="16" /> Nuevo usuario</button>
        }
      </header>

      <article class="card filters">
        <div class="field">
          <label for="us-q">Buscar</label>
          <div class="input-wrap"><app-icon name="search" [size]="16" />
            <input id="us-q" type="search" [value]="searchText()" (input)="searchText.set(val($event))" autocomplete="off" placeholder="Nombre o correo" /></div>
        </div>
        @if (roles().length) {
          <div class="field">
            <label for="us-r">Rol</label>
            <div class="input-wrap">
              <select id="us-r" (change)="setParam('role', val($event))">
                <option value="" [selected]="!f().role">Todos</option>
                @for (r of roles(); track r._id) { <option [value]="r._id" [selected]="r._id === f().role">{{ r.name }}</option> }
              </select>
            </div>
          </div>
        }
      </article>
      <div class="bar">
        <div class="seg" role="group" aria-label="Estado de la cuenta">
          @for (t of tabs; track t.v) { <button type="button" [class.on]="f().status === t.v" (click)="setParam('status', t.v)">{{ t.l }}</button> }
        </div>
        @if (hasFilters()) { <button class="link" type="button" (click)="clear()">Limpiar filtros</button> }
      </div>
      @if (error()) { <div class="alert danger">{{ error() }} <button class="link" type="button" (click)="refresh()">Reintentar</button></div> }

      <article class="card tcard" [class.dim]="loading() && !!data()">
        <div class="scroll">
          <table class="dt">
            <thead><tr><th>Usuario</th><th>Rol</th><th>Estado</th><th>Último acceso</th><th class="num">Acciones</th></tr></thead>
            <tbody>
              @if (loading() && !data()) {
                @for (i of [1, 2, 3, 4]; track i) { <tr><td colspan="5"><div class="skeleton sk-row"></div></td></tr> }
              } @else {
                @for (u of data()?.items ?? []; track u._id) {
                  <tr [class.off]="!u.isActive">
                    <td><div class="who">
                      <span class="avatar">{{ initials(u.name) }}</span>
                      <div class="cell-2">
                        <strong>{{ u.name }}@if (u._id === selfId) { <span class="badge info">Tú</span> }@if (u.isSuperAdmin) { <span class="badge">Principal</span> }</strong>
                        <small class="muted">{{ u.email }}</small>
                      </div>
                    </div></td>
                    <td><span class="badge info">{{ roleLabel(u.role?.name) }}</span></td>
                    <td><span [class]="'badge ' + state(u).t">{{ state(u).l }}</span></td>
                    <td class="muted">{{ u.lastLogin ? (u.lastLogin | date: 'dd/MM/yyyy HH:mm') : 'Nunca' }}</td>
                    <td class="num"><div class="row-actions">
                      @if (canUpdate && manageable(u)) {
                        <button type="button" class="ib" (click)="editing.set(u)" [attr.aria-label]="'Editar ' + u.name" title="Editar"><app-icon name="edit" [size]="16" /></button>
                      }
                      @if (canUnlock && u.isLocked && u._id !== selfId && manageable(u)) {
                        <button type="button" class="ib ok" (click)="unlock(u)" [attr.aria-label]="'Desbloquear ' + u.name" title="Desbloquear"><app-icon name="unlock" [size]="16" /></button>
                      }
                      @if (canReset && u._id !== selfId && manageable(u)) {
                        <button type="button" class="ib" (click)="resetting.set(u)" [attr.aria-label]="'Restablecer contraseña de ' + u.name" title="Restablecer contraseña"><app-icon name="key" [size]="16" /></button>
                      }
                      @if (canAudit) {
                        <a class="ib" routerLink="/audit" [queryParams]="{ user: u._id }" [attr.aria-label]="'Ver actividad de ' + u.name" title="Ver actividad"><app-icon name="clock" [size]="16" /></a>
                      }
                    </div></td>
                  </tr>
                } @empty {
                  <tr><td colspan="5"><div class="empty-state">
                    <app-icon name="users" [size]="38" />
                    <p>{{ hasFilters() ? 'No hay usuarios con esos filtros.' : 'No hay usuarios registrados.' }}</p>
                    @if (hasFilters()) { <button class="btn btn-ghost" type="button" (click)="clear()">Limpiar filtros</button> }
                  </div></td></tr>
                }
              }
            </tbody>
          </table>
        </div>
        @if (data(); as d) { <app-pager [page]="d.page" [total]="d.total" [limit]="d.limit" (pageChange)="go($event)" /> }
      </article>
    </section>
    @if (editing(); as e) {
      <app-user-form [user]="e === 'new' ? null : e" [roles]="assignable()" [selfId]="selfId"
        (saved)="editing.set(null); refresh()" (closed)="editing.set(null)" />
    }
    @if (resetting(); as u) {
      <app-reset-dialog [user]="u" (done)="resetting.set(null); refresh()" (closed)="resetting.set(null)" />
    }`,
  styles: [`
    .page { display: grid; gap: 16px; animation: fadeUp .35s ease; }
    .link { color: var(--primary); font-weight: 600; font-size: 13px; background: none; border: 0; cursor: pointer; font-family: inherit; }
    .who { display: flex; align-items: center; gap: 12px; }
    .who strong { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .avatar { width: 38px; height: 38px; border-radius: 50%; background: var(--grad); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 13px; flex: none; }
    tr.off { opacity: .6; }
    .row-actions { display: inline-flex; gap: 4px; }
    .ib { width: 34px; height: 34px; display: grid; place-items: center; border-radius: 10px; border: 0; background: none; color: var(--text-2); cursor: pointer; transition: .15s; }
    .ib:hover { background: var(--primary-soft); color: var(--primary); }
    .ib.ok { color: var(--success); } .ib.ok:hover { background: var(--success-soft); }
  `],
})
export class Users {
  private api = inject(UsersApi);
  private rolesApi = inject(RolesApi);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private auth = inject(AuthService);

  readonly tabs = TABS;
  readonly canCreate = this.auth.has('user:create');
  readonly canUpdate = this.auth.has('user:update');
  readonly canUnlock = this.auth.has('user:unlock');
  readonly canReset = this.auth.has('user:reset-password');
  readonly canAudit = this.auth.has('audit:read');
  readonly selfId = this.auth.user()?.id ?? null;

  roles = signal<RoleRow[]>([]);
  data = signal<Page<UserRow> | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);
  editing = signal<UserRow | 'new' | null>(null);
  resetting = signal<UserRow | null>(null);
  private reload = signal(0);

  private viewerIsAdmin = computed(() => this.auth.user()?.role === 'ADMIN');
  assignable = computed(() => {
    const mine = new Set(this.auth.user()?.permissions ?? []);
    return this.roles()
      .filter((r) => this.viewerIsAdmin() || (r.name !== 'ADMIN' && r.permissions.every((p) => mine.has(p))))
      .map((r) => ({ _id: r._id, name: r.name }));
  });

  private qp = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  f = computed(() => {
    const q = this.qp();
    const role = q.get('role') ?? '';
    const status = q.get('status') ?? '';
    return {
      search: (q.get('search') ?? '').slice(0, 60),
      role: OID.test(role) ? role : '',
      status: ['active', 'inactive', 'locked'].includes(status) ? status : '',
      page: Math.max(1, Math.floor(Number(q.get('page'))) || 1),
    };
  });
  hasFilters = computed(() => !!(this.f().search || this.f().role || this.f().status));
  searchText = linkedSignal(() => this.f().search);

  constructor() {
    if (this.auth.has('role:read')) {
      this.rolesApi.list().subscribe({
        next: (roles) => this.roles.set(roles),
        error: (e) => this.error.set(errMsg(e)),
      });
    }
    toObservable(computed(() => ({ f: this.f(), reload: this.reload() })))
      .pipe(
        tap(() => { this.loading.set(true); this.error.set(null); }),
        switchMap(({ f }) => this.api.page({ ...f, limit: 20 }).pipe(catchError((e) => {
          this.error.set(errMsg(e));
          return of(null);
        }))),
        takeUntilDestroyed()
      )
      .subscribe((res) => {
        this.loading.set(false);
        if (!res) return;
        this.data.set(res);
        if (!res.items.length && res.page > 1) this.go(Math.max(1, Math.ceil(res.total / res.limit)));
      });
    toObservable(this.searchText)
      .pipe(
        debounceTime(300), map((v) => v.trim()), distinctUntilChanged(),
        filter((v) => v !== this.f().search), takeUntilDestroyed()
      )
      .subscribe((v) => this.setParam('search', v));
  }

  val(e: Event) { return (e.target as HTMLInputElement | HTMLSelectElement).value; }
  roleLabel(name?: string) { return name ? ROLE_LABELS[name] ?? name : '—'; }
  initials(name: string) { return name.split(' ').slice(0, 2).map((part) => part[0] ?? '').join('').toUpperCase(); }
  state(user: UserRow) {
    if (!user.isActive) return { l: 'Inactivo', t: '' };
    if (user.isLocked) return { l: 'Bloqueado', t: 'danger' };
    if (user.lockUntil && new Date(user.lockUntil).getTime() > Date.now()) return { l: 'En espera', t: 'warn' };
    return { l: 'Activo', t: 'success' };
  }
  manageable(user: UserRow) {
    if (user._id === this.selfId) return true;
    if (user.isSuperAdmin) return false;
    return user.role?.name !== 'ADMIN' || this.viewerIsAdmin();
  }
  setParam(key: string, value: string) {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [key]: value || null, ...(key === 'page' ? {} : { page: null }) },
      queryParamsHandling: 'merge',
    });
  }
  go(page: number) { this.setParam('page', page > 1 ? String(page) : ''); }
  clear() {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { search: null, role: null, status: null, page: null },
      queryParamsHandling: 'merge',
    });
  }
  refresh() { this.reload.update((n) => n + 1); }

  async unlock(user: UserRow) {
    const ok = await this.confirm.ask({
      title: 'Desbloquear usuario',
      message: `${user.name} podrá volver a iniciar sesión. Se reinicia su contador de intentos fallidos.`,
      confirmText: 'Desbloquear',
      tone: 'primary',
    });
    if (!ok) return;
    this.api.unlock(user._id).subscribe({
      next: () => { this.toast.success('Usuario desbloqueado'); this.refresh(); },
      error: (e) => this.toast.error(errMsg(e)),
    });
  }
}
