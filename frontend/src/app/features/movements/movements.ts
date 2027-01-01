import { DatePipe, DecimalPipe, formatDate } from '@angular/common';
import { ChangeDetectionStrategy, Component, WritableSignal, computed, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { blobErrMsg, saveBlob } from '../../core/download';
import { addDays, endOfDayIso, startOfDayIso, todayYmd, validYmd } from '../../core/format';
import { errMsg } from '../../core/http-utils';
import { MovementsApi } from '../../core/inventory.api';
import { MovementLine, MovementQuery, MovementType, Page } from '../../core/inventory.models';
import { ToastService } from '../../core/toast.service';
import { UserLite, UsersApi } from '../../core/users.api';
import { IconComponent, IconName } from '../../shared/icon';
import { Modal } from '../../shared/modal';
import { Pager } from '../../shared/pager';

const OID = /^[a-f\d]{24}$/i;
const BATCH = /^[A-Za-z0-9-]{1,64}$/;
const TYPE_VIEW: Record<MovementType, { label: string; tone: string; icon: IconName }> = {
  IN: { label: 'Entrada', tone: 'success', icon: 'arrowDown' },
  OUT: { label: 'Salida', tone: 'danger', icon: 'arrowUp' },
  ADJUST: { label: 'Ajuste', tone: 'info', icon: 'swap' },
};
const REASON: Record<string, string> = {
  COMPRA: 'Compra', DEVOLUCION: 'Devolución', DONACION: 'Donación', CONSUMO: 'Consumo', ENTREGA: 'Entrega de equipo',
  REEMPLAZO: 'Reemplazo', BAJA: 'Baja', CONTEO: 'Conteo físico', DANO: 'Daño o pérdida', CORRECCION: 'Corrección', OTRO: 'Otro',
};

@Component({
  selector: 'app-movements',
  imports: [DecimalPipe, DatePipe, IconComponent, Modal, Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-head">
        <div>
          <h1>Movimientos</h1>
          <p class="muted">Historial de entradas, salidas y ajustes de inventario.</p>
        </div>
        @if (canExport) {
          <button class="btn btn-ghost" type="button" (click)="export()" [disabled]="exporting()">
            @if (exporting()) { <span class="spinner dark"></span> Exportando… } @else { <app-icon name="download" [size]="16" /> Exportar CSV }
          </button>
        }
      </header>

      <article class="card filters">
        <div class="field">
          <label for="mv-q">Producto</label>
          <div class="input-wrap"><app-icon name="search" [size]="16" />
            <input id="mv-q" type="search" [value]="searchText()" (input)="searchText.set(val($event))" autocomplete="off" placeholder="Nombre, SKU, código o modelo" /></div>
        </div>
        <div class="field">
          <label for="mv-d">Área</label>
          <div class="input-wrap"><input id="mv-d" type="search" [value]="deptText()" (input)="deptText.set(val($event))" autocomplete="off" placeholder="Ej.: Contabilidad" /></div>
        </div>
        @if (canUsers) {
          <div class="field">
            <label for="mv-u">Usuario</label>
            <div class="input-wrap">
              <select id="mv-u" (change)="setParam('user', val($event))">
                <option value="" [selected]="!f().user">Todos</option>
                @for (u of users(); track u._id) { <option [value]="u._id" [selected]="u._id === f().user">{{ u.name }}</option> }
              </select>
            </div>
          </div>
        }
        <div class="field">
          <label for="mv-m">Captura</label>
          <div class="input-wrap">
            <select id="mv-m" (change)="setParam('method', val($event))">
              <option value="" [selected]="!f().method">Todas</option>
              <option value="SCAN" [selected]="f().method === 'SCAN'">Escáner</option>
              <option value="MANUAL" [selected]="f().method === 'MANUAL'">Manual</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label for="mv-f">Desde</label>
          <div class="input-wrap"><input id="mv-f" type="date" [value]="f().from" [attr.max]="today" (change)="onFrom($event)" /></div>
        </div>
        <div class="field">
          <label for="mv-t">Hasta</label>
          <div class="input-wrap"><input id="mv-t" type="date" [value]="f().to" [attr.max]="today" (change)="onTo($event)" /></div>
        </div>
      </article>

      <div class="bar">
        <div class="seg" role="group" aria-label="Tipo de movimiento">
          @for (t of typeTabs; track t.v) { <button type="button" [class.on]="f().type === t.v" (click)="setParam('type', t.v)">{{ t.l }}</button> }
        </div>
        <div class="chips">
          <button class="chip" type="button" (click)="range(1)">Hoy</button>
          <button class="chip" type="button" (click)="range(7)">7 días</button>
          <button class="chip" type="button" (click)="range(30)">30 días</button>
          @if (f().batch) {
            <button class="chip on" type="button" (click)="setParam('batch', '')" aria-label="Quitar filtro de lote">
              Lote {{ f().batch.slice(0, 8) }} <app-icon name="x" [size]="12" /></button>
          }
          @if (hasFilters()) { <button class="link" type="button" (click)="clear()">Limpiar filtros</button> }
        </div>
      </div>

      @if (error()) { <div class="alert danger">{{ error() }} <button class="link" type="button" (click)="refresh()">Reintentar</button></div> }

      <article class="card tcard" [class.dim]="loading() && !!data()">
        <div class="scroll">
          <table class="dt">
            <thead>
              <tr><th>Fecha</th><th>Tipo</th><th>Producto</th><th class="num">Cantidad</th><th class="num">Stock</th><th>Motivo / destino</th><th>Usuario</th><th>Captura</th></tr>
            </thead>
            <tbody>
              @if (loading() && !data()) {
                @for (i of [1, 2, 3, 4, 5, 6]; track i) { <tr><td colspan="8"><div class="skeleton sk-row"></div></td></tr> }
              } @else {
                @for (m of data()?.items ?? []; track m._id) {
                  <tr class="click" tabindex="0" (click)="detail.set(m)" (keydown.enter)="detail.set(m)">
                    <td><div class="cell-2"><span>{{ m.createdAt | date: 'dd/MM/yyyy' }}</span><small class="muted">{{ m.createdAt | date: 'HH:mm:ss' }}</small></div></td>
                    <td><span [class]="'badge ' + view[m.type].tone"><app-icon [name]="view[m.type].icon" [size]="12" /> {{ view[m.type].label }}</span></td>
                    <td><div class="cell-2"><strong>{{ m.product.name }}</strong><small class="muted">{{ m.product.sku }}</small></div></td>
                    <td class="num"><b [class]="m.delta > 0 ? 'pos' : 'neg'">{{ m.delta > 0 ? '+' : '' }}{{ m.delta | number }}</b></td>
                    <td class="num muted">{{ m.stockBefore }} → <b>{{ m.stockAfter }}</b></td>
                    <td><div class="cell-2"><span>{{ reason(m.reason) }}</span>@if (dest(m)) { <small class="muted">{{ dest(m) }}</small> }</div></td>
                    <td>{{ m.user?.name }}</td>
                    <td><span class="muted">{{ m.method === 'SCAN' ? 'Escáner' : 'Manual' }}</span></td>
                  </tr>
                } @empty {
                  <tr><td colspan="8">
                    <div class="empty-state">
                      <app-icon name="swap" [size]="38" />
                      <p>{{ hasFilters() ? 'No hay movimientos con esos filtros.' : 'Todavía no hay movimientos registrados.' }}</p>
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

    @if (detail(); as m) {
      <app-modal [title]="view[m.type].label + ' · ' + m.product.name" [width]="620" (closed)="detail.set(null)">
        <dl class="kv">
          @for (r of detailRows(); track r[0]) { <dt>{{ r[0] }}</dt><dd>{{ r[1] }}</dd> }
        </dl>
        <div class="foot">
          <button class="btn btn-ghost" type="button" (click)="detail.set(null)">Cerrar</button>
          <button class="btn btn-primary" type="button" (click)="viewBatch(m)">Ver todo el lote</button>
        </div>
      </app-modal>
    }`,
  styles: [`
    .page { display: grid; gap: 16px; animation: fadeUp .35s ease; }
    .spinner.dark { border-color: var(--border); border-top-color: var(--primary); }
    .foot { display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
  `],
})
export class Movements {
  private api = inject(MovementsApi);
  private usersApi = inject(UsersApi);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toast = inject(ToastService);
  private auth = inject(AuthService);

  readonly canExport = this.auth.has('report:read');
  readonly canUsers = this.auth.has('user:read');
  readonly today = todayYmd();
  readonly view = TYPE_VIEW;
  readonly typeTabs = [{ v: '', l: 'Todos' }, { v: 'IN', l: 'Entradas' }, { v: 'OUT', l: 'Salidas' }, { v: 'ADJUST', l: 'Ajustes' }];

  users = signal<UserLite[]>([]);
  data = signal<Page<MovementLine> | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);
  detail = signal<MovementLine | null>(null);
  exporting = signal(false);
  private reload = signal(0);

  private qp = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  /** Filtros leídos de la URL y validados. */
  f = computed(() => {
    const q = this.qp();
    const pick = (k: string, ok: string[]) => { const v = q.get(k) ?? ''; return ok.includes(v) ? v : ''; };
    const user = q.get('user') ?? '';
    const batch = q.get('batch') ?? '';
    return {
      type: pick('type', ['IN', 'OUT', 'ADJUST']),
      method: pick('method', ['SCAN', 'MANUAL']),
      search: (q.get('search') ?? '').slice(0, 60),
      department: (q.get('department') ?? '').slice(0, 80),
      user: OID.test(user) ? user : '',
      batch: BATCH.test(batch) ? batch : '',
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
  deptText = linkedSignal(() => this.f().department);

  detailRows = computed<[string, string][]>(() => {
    const m = this.detail();
    if (!m) return [];
    const rows: [string, string][] = [
      ['Fecha', formatDate(m.createdAt, 'dd/MM/yyyy HH:mm:ss', 'es-DO')],
      ['Tipo', TYPE_VIEW[m.type].label],
      ['Producto', `${m.product.name} (${m.product.sku})`],
      ['Código de barras', m.product.barcode ?? ''],
      ['Modelo', m.product.modelo ?? ''],
      ['Cantidad', `${m.delta > 0 ? '+' : ''}${m.delta}`],
      ['Stock', `${m.stockBefore} → ${m.stockAfter}`],
      ['Motivo', this.reason(m.reason)],
      ['Captura', m.method === 'SCAN' ? 'Escáner' : 'Manual'],
      ['Usuario', m.user?.name ?? ''],
      ['Área', m.department ?? ''],
      ['Impresora / equipo', m.printer ?? ''],
      ['Recibe', m.receivedBy ?? ''],
      ['Proveedor', m.supplier ?? ''],
      ['Referencia', m.reference ?? ''],
      ['Notas', m.notes ?? ''],
      ['Lote', m.batchId],
    ];
    return rows.filter((r) => r[1]);
  });

  constructor() {
    if (this.canUsers) this.usersApi.list().subscribe({ next: (u) => this.users.set(u), error: () => undefined });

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

    this.bindText('search', this.searchText);
    this.bindText('department', this.deptText);
  }

  private bindText(key: 'search' | 'department', s: WritableSignal<string>) {
    toObservable(s)
      .pipe(debounceTime(300), map((v) => v.trim()), distinctUntilChanged(), filter((v) => v !== this.f()[key]), takeUntilDestroyed())
      .subscribe((v) => this.setParam(key, v));
  }

  private query(f: ReturnType<Movements['f']>, paged = true): MovementQuery {
    return {
      type: f.type, method: f.method, search: f.search, department: f.department, batch: f.batch, user: f.user,
      from: f.from ? startOfDayIso(f.from) : '', to: f.to ? endOfDayIso(f.to) : '',
      ...(paged ? { page: f.page, limit: 25 } : {}),
    };
  }

  val(e: Event) { return (e.target as HTMLInputElement | HTMLSelectElement).value; }
  reason(r: string) { return REASON[r] ?? r; }
  dest(m: MovementLine) { return [m.department, m.printer, m.supplier].filter(Boolean).join(' · '); }

  setParams(p: Record<string, string>, resetPage = true) {
    const qp: Record<string, string | null> = {};
    for (const [k, v] of Object.entries(p)) qp[k] = v || null;
    if (resetPage) qp['page'] = null;
    this.router.navigate([], { relativeTo: this.route, queryParams: qp, queryParamsHandling: 'merge' });
  }
  setParam(key: string, value: string) { this.setParams({ [key]: value }); }
  go(page: number) { this.setParams({ page: page > 1 ? String(page) : '' }, false); }
  refresh() { this.reload.update((n) => n + 1); }

  clear() {
    this.setParams({ type: '', method: '', search: '', department: '', batch: '', user: '', from: '', to: '' });
  }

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

  viewBatch(m: MovementLine) {
    this.detail.set(null);
    this.setParams({ batch: m.batchId });
  }

  export() {
    this.exporting.set(true);
    this.api.export(this.query(this.f(), false)).subscribe({
      next: (blob) => {
        saveBlob(blob, `movimientos-${todayYmd()}.csv`);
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