import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';
import { AuditApi, AuditEntry, AuditQuery } from '../../core/audit.api';
import { blobErrMsg, saveBlob } from '../../core/download';
import { addDays, endOfDayIso, startOfDayIso, todayYmd, validYmd } from '../../core/format';
import { errMsg } from '../../core/http-utils';
import { Page } from '../../core/inventory.models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon';
import { Modal } from '../../shared/modal';
import { Pager } from '../../shared/pager';
import { formatDate } from '@angular/common';

const OID = /^[a-f\d]{24}$/i;

const LABEL: Record<string, string> = {
  LOGIN_OK: 'Inicio de sesión', LOGIN_FAIL: 'Intento de acceso fallido', LOGIN_BLOCKED: 'Acceso con cuenta bloqueada',
  LOGIN_DELAYED: 'Acceso en espera por intentos', LOGOUT: 'Cierre de sesión', REFRESH_REJECTED: 'Sesión rechazada',
  USER_LOCKED: 'Usuario bloqueado', USER_UNLOCKED: 'Usuario desbloqueado', ACCESS_DENIED: 'Acceso denegado',
  PASSWORD_CHANGED: 'Cambio de contraseña', PASSWORD_RESET_REQUESTED: 'Solicitud de restablecimiento',
  PASSWORD_RESET_DONE: 'Contraseña restablecida', USER_PASSWORD_RESET_BY_ADMIN: 'Contraseña restablecida por administrador',
  ADMIN_PASSWORD_RESET_CLI: 'Reset del administrador por consola',
  USER_CREATED: 'Usuario creado', USER_UPDATED: 'Usuario actualizado',
  BRAND_CREATED: 'Marca creada', BRAND_UPDATED: 'Marca actualizada', BRAND_DELETED: 'Marca eliminada',
  CATEGORY_CREATED: 'Categoría creada', CATEGORY_UPDATED: 'Categoría actualizada', CATEGORY_DELETED: 'Categoría eliminada',
  ROLE_CREATED: 'Rol creado', ROLE_UPDATED: 'Rol actualizado', ROLE_DELETED: 'Rol eliminado',
  PRODUCT_CREATED: 'Producto creado', PRODUCT_UPDATED: 'Producto actualizado', PRODUCT_DEACTIVATED: 'Producto desactivado',
  MOVEMENT_IN: 'Entrada de inventario', MOVEMENT_OUT: 'Salida de inventario', MOVEMENT_ADJUST: 'Ajuste de inventario',
  MOVEMENTS_EXPORTED: 'Exportación de movimientos', AUDIT_EXPORTED: 'Exportación de auditoría',
};
const TONE: Record<string, string> = {
  LOGIN_BLOCKED: 'danger', USER_LOCKED: 'danger', ACCESS_DENIED: 'danger', REFRESH_REJECTED: 'danger',
  BRAND_DELETED: 'danger', CATEGORY_DELETED: 'danger', ROLE_DELETED: 'danger', PRODUCT_DEACTIVATED: 'danger',
  LOGIN_FAIL: 'warn', LOGIN_DELAYED: 'warn', PASSWORD_RESET_REQUESTED: 'warn', USER_PASSWORD_RESET_BY_ADMIN: 'warn',
  ADMIN_PASSWORD_RESET_CLI: 'warn', MOVEMENTS_EXPORTED: 'warn', AUDIT_EXPORTED: 'warn',
  LOGIN_OK: 'success', USER_UNLOCKED: 'success', PASSWORD_RESET_DONE: 'success', PASSWORD_CHANGED: 'success',
  MOVEMENT_IN: 'info', MOVEMENT_OUT: 'info', MOVEMENT_ADJUST: 'info',
};
const tone = (a: string) => TONE[a] ?? (/_CREATED$/.test(a) ? 'success' : /_UPDATED$/.test(a) ? 'info' : '');

@Component({
  selector: 'app-audit',
  imports: [DatePipe, IconComponent, Modal, Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-head">
        <div>
          <h1>Auditoría</h1>
          <p class="muted">Registro de cada acción realizada en el sistema, incluidos los intentos de acceso.</p>
        </div>
        <button class="btn btn-ghost" type="button" (click)="export()" [disabled]="exporting()">
          @if (exporting()) { <span class="spinner dark"></span> Exportando… } @else { <app-icon name="download" [size]="16" /> Exportar CSV }
        </button>
      </header>

      <article class="card filters">
        <div class="field">
          <label for="au-q">Usuario, IP o ruta</label>
          <div class="input-wrap"><app-icon name="search" [size]="16" />
            <input id="au-q" type="search" [value]="searchText()" (input)="searchText.set(val($event))" autocomplete="off" placeholder="correo@empresa.com" /></div>
        </div>
        <div class="field">
          <label for="au-a">Acción</label>
          <div class="input-wrap">
            <select id="au-a" (change)="setParam('action', val($event))">
              <option value="" [selected]="!f().action">Todas</option>
              @for (a of actionOptions(); track a.value) { <option [value]="a.value" [selected]="a.value === f().action">{{ a.label }}</option> }
            </select>
          </div>
        </div>
        <div class="field">
          <label for="au-f">Desde</label>
          <div class="input-wrap"><input id="au-f" type="date" [value]="f().from" [attr.max]="today" (change)="onFrom($event)" /></div>
        </div>
        <div class="field">
          <label for="au-t">Hasta</label>
          <div class="input-wrap"><input id="au-t" type="date" [value]="f().to" [attr.max]="today" (change)="onTo($event)" /></div>
        </div>
      </article>

      <div class="bar">
        <div class="seg" role="group" aria-label="Grupo de eventos">
          @for (g of groups; track g.v) { <button type="button" [class.on]="f().group === g.v" (click)="setParam('group', g.v)">{{ g.l }}</button> }
        </div>
        <div class="chips">
          <button class="chip" type="button" (click)="range(1)">Hoy</button>
          <button class="chip" type="button" (click)="range(7)">7 días</button>
          <button class="chip" type="button" (click)="range(30)">30 días</button>
          @if (f().user) {
            <button class="chip on" type="button" (click)="setParam('user', '')" aria-label="Quitar filtro de usuario">Usuario específico <app-icon name="x" [size]="12" /></button>
          }
          @if (hasFilters()) { <button class="link" type="button" (click)="clear()">Limpiar filtros</button> }
        </div>
      </div>

      @if (error()) { <div class="alert danger">{{ error() }} <button class="link" type="button" (click)="refresh()">Reintentar</button></div> }

      <article class="card tcard" [class.dim]="loading() && !!data()">
        <div class="scroll">
          <table class="dt">
            <thead><tr><th>Fecha y hora</th><th>Usuario</th><th>Acción</th><th>Recurso</th><th>Resultado</th><th>IP</th></tr></thead>
            <tbody>
              @if (loading() && !data()) {
                @for (i of [1, 2, 3, 4, 5, 6]; track i) { <tr><td colspan="6"><div class="skeleton sk-row"></div></td></tr> }
              } @else {
                @for (a of data()?.items ?? []; track a._id) {
                  <tr class="click" tabindex="0" (click)="detail.set(a)" (keydown.enter)="detail.set(a)">
                    <td><div class="cell-2"><span>{{ a.createdAt | date: 'dd/MM/yyyy' }}</span><small class="muted">{{ a.createdAt | date: 'HH:mm:ss' }}</small></div></td>
                    <td>{{ a.email || 'sistema' }}</td>
                    <td><span [class]="'badge ' + tone(a.action)">{{ label(a.action) }}</span></td>
                    <td><div class="cell-2"><span>{{ a.entity || '—' }}</span>@if (a.entityId) { <small class="muted mono">{{ a.entityId.slice(0, 10) }}</small> }</div></td>
                    <td>@if (a.status) { <span [class]="'badge ' + statusTone(a.status)">{{ a.status }}</span> } @else { <span class="muted">—</span> }</td>
                    <td class="mono muted">{{ a.ip || '—' }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="6">
                    <div class="empty-state">
                      <app-icon name="clock" [size]="38" />
                      <p>{{ hasFilters() ? 'No hay eventos con esos filtros.' : 'Todavía no hay eventos registrados.' }}</p>
                      @if (hasFilters()) { <button class="btn btn-ghost" type="button" (click)="clear()">Limpiar filtros</button> }
                    </div>
                  </td></tr>
                }
              }
            </tbody>
          </table>
        </div>
        @if (data(); as d) { <app-pager [page]="d.page" [total]="d.total" [limit]="d.limit" (pageChange)="go($event)" /> }
      </article>
    </section>

    @if (detail(); as a) {
      <app-modal [title]="label(a.action)" [width]="640" (closed)="detail.set(null)">
        <dl class="kv">
          @for (r of detailRows(); track r[0]) { <dt>{{ r[0] }}</dt><dd>{{ r[1] }}</dd> }
        </dl>
        @if (metaJson(); as j) {
          <p class="muted" style="margin:0 0 6px;font-size:13px">Detalles registrados</p>
          <pre class="json">{{ j }}</pre>
        }
        <div class="foot">
          <button class="btn btn-ghost" type="button" (click)="detail.set(null)">Cerrar</button>
          @if (a.user) { <button class="btn btn-primary" type="button" (click)="byUser(a)">Ver actividad de este usuario</button> }
        </div>
      </app-modal>
    }`,
  styles: [`
    .page { display: grid; gap: 16px; animation: fadeUp .35s ease; }
    .spinner.dark { border-color: var(--border); border-top-color: var(--primary); }
    .foot { display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
  `],
})
export class Audit {
  private api = inject(AuditApi);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toast = inject(ToastService);

  readonly today = todayYmd();
  readonly tone = tone;
  readonly groups = [{ v: '', l: 'Todo' }, { v: 'security', l: 'Seguridad' }, { v: 'changes', l: 'Cambios' }, { v: 'movements', l: 'Movimientos' }];

  actions = signal<string[]>([]);
  data = signal<Page<AuditEntry> | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);
  detail = signal<AuditEntry | null>(null);
  exporting = signal(false);
  private reload = signal(0);

  private qp = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  f = computed(() => {
    const q = this.qp();
    const user = q.get('user') ?? '';
    const action = (q.get('action') ?? '').slice(0, 100);
    const group = q.get('group') ?? '';
    return {
      search: (q.get('search') ?? '').slice(0, 80),
      action: /^[\w :/.\-]*$/.test(action) ? action : '',
      group: ['security', 'changes', 'movements'].includes(group) ? group : '',
      user: OID.test(user) ? user : '',
      from: validYmd(q.get('from')),
      to: validYmd(q.get('to')),
      page: Math.max(1, Math.floor(Number(q.get('page'))) || 1),
    };
  });

  hasFilters = computed(() => {
    const { page, ...rest } = this.f();
    return Object.values(rest).some(Boolean);
  });
  searchText = linkedSignal(() => this.f().search);

  actionOptions = computed(() =>
    this.actions().map((a) => ({ value: a, label: this.label(a) })).sort((x, y) => x.label.localeCompare(y.label, 'es'))
  );

  detailRows = computed<[string, string][]>(() => {
    const a = this.detail();
    if (!a) return [];
    const rows: [string, string][] = [
      ['Fecha', formatDate(a.createdAt, 'dd/MM/yyyy HH:mm:ss', 'es-DO')],
      ['Usuario', a.email ?? 'sistema'],
      ['ID de usuario', a.user ?? ''],
      ['Acción', `${this.label(a.action)} (${a.action})`],
      ['Recurso', [a.entity, a.entityId].filter(Boolean).join(' · ')],
      ['Solicitud', [a.method, a.path].filter(Boolean).join(' ')],
      ['Resultado', a.status ? String(a.status) : ''],
      ['IP', a.ip ?? ''],
      ['Navegador', a.userAgent ?? ''],
    ];
    return rows.filter((r) => r[1]);
  });
  metaJson = computed(() => {
    const m = this.detail()?.meta;
    return m && typeof m === 'object' && Object.keys(m).length ? JSON.stringify(m, null, 2) : '';
  });

  constructor() {
    this.api.actions().subscribe({ next: (a) => this.actions.set(a), error: () => undefined });

    toObservable(computed(() => ({ f: this.f(), r: this.reload() })))
      .pipe(
        tap(() => { this.loading.set(true); this.error.set(null); }),
        switchMap(({ f }) => this.api.list(this.query(f)).pipe(catchError((e) => { this.error.set(errMsg(e)); return of(null); }))),
        takeUntilDestroyed()
      )
      .subscribe((res) => {
        this.loading.set(false);
        if (!res) return;
        this.data.set(res);
        if (!res.items.length && res.page > 1) this.go(Math.max(1, Math.ceil(res.total / res.limit)));
      });

    toObservable(this.searchText)
      .pipe(debounceTime(300), map((v) => v.trim()), distinctUntilChanged(), filter((v) => v !== this.f().search), takeUntilDestroyed())
      .subscribe((v) => this.setParam('search', v));
  }

  private query(f: ReturnType<Audit['f']>, paged = true): AuditQuery {
    return {
      search: f.search, action: f.action, group: f.group, user: f.user,
      from: f.from ? startOfDayIso(f.from) : '', to: f.to ? endOfDayIso(f.to) : '',
      ...(paged ? { page: f.page, limit: 50 } : {}),
    };
  }

  val(e: Event) { return (e.target as HTMLInputElement | HTMLSelectElement).value; }
  label(a: string) { return LABEL[a] ?? a; }
  statusTone(s: number) { return s >= 500 ? 'danger' : s >= 400 ? 'warn' : s >= 200 ? 'success' : ''; }

  setParams(p: Record<string, string>, resetPage = true) {
    const qp: Record<string, string | null> = {};
    for (const [k, v] of Object.entries(p)) qp[k] = v || null;
    if (resetPage) qp['page'] = null;
    this.router.navigate([], { relativeTo: this.route, queryParams: qp, queryParamsHandling: 'merge' });
  }
  setParam(key: string, value: string) { this.setParams({ [key]: value }); }
  go(page: number) { this.setParams({ page: page > 1 ? String(page) : '' }, false); }
  refresh() { this.reload.update((n) => n + 1); }
  clear() { this.setParams({ search: '', action: '', group: '', user: '', from: '', to: '' }); }

  onFrom(e: Event) {
    const v = validYmd(this.val(e));
    const to = this.f().to;
    this.setParams(v && to && v > to ? { from: v, to: v } : { from: v });
  }
  onTo(e: Event) {
    const v = validYmd(this.val(e));
    const from = this.f().from;
    this.setParams(v && from && v < from ? { from: v, to: v } : { to: v });
  }
  range(days: number) {
    const t = todayYmd();
    this.setParams({ from: addDays(t, -(days - 1)), to: t });
  }

  byUser(a: AuditEntry) {
    this.detail.set(null);
    if (a.user) this.setParams({ user: a.user });
  }

  export() {
    this.exporting.set(true);
    this.api.export(this.query(this.f(), false)).subscribe({
      next: (blob) => {
        saveBlob(blob, `auditoria-${todayYmd()}.csv`);
        this.exporting.set(false);
        this.toast.success('Exportación lista');
      },
      error: async (e) => {
        this.toast.error(await blobErrMsg(e));
        this.exporting.set(false);
      },
    });
  }
}