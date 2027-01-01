import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ChartData } from 'chart.js';
import { timer } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { ago, greeting, shortDay, todayYmd } from '../../core/format';
import { errMsg } from '../../core/http-utils';
import { HasPermissionDirective } from '../../core/permission.directive';
import { ChartComponent } from '../../shared/chart';
import { IconComponent } from '../../shared/icon';
import { KpiComponent } from '../../shared/kpi';
import { CriticalItem, DashboardData, DashboardService } from './dashboard.service';

const PALETTE = ['#6366f1', '#22d3ee', '#f59e0b', '#10b981', '#f43f5e', '#a78bfa', '#94a3b8'];
const cut = (s: string, n = 24) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

const SEC_LABEL: Record<string, string> = {
  LOGIN_FAIL: 'Intento de acceso fallido',
  USER_LOCKED: 'Usuario bloqueado',
  USER_UNLOCKED: 'Usuario desbloqueado',
  ACCESS_DENIED: 'Acceso denegado a un recurso',
  PASSWORD_RESET_REQUESTED: 'Solicitud de restablecimiento',
  PASSWORD_RESET_DONE: 'Contraseña restablecida',
  USER_PASSWORD_RESET_BY_ADMIN: 'Contraseña restablecida por un administrador',
  ADMIN_PASSWORD_RESET_CLI: 'Reset del administrador por consola',
};
const SEC_TONE: Record<string, string> = {
  LOGIN_FAIL: 'warn', USER_LOCKED: 'danger', ACCESS_DENIED: 'danger',
  USER_UNLOCKED: 'success', PASSWORD_RESET_DONE: 'success',
};

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, DecimalPipe, DatePipe, IconComponent, ChartComponent, KpiComponent, HasPermissionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="hero">
        <div>
          <h1>{{ greet }}, {{ firstName() }}</h1>
          <p class="muted">
            <span class="badge info">{{ auth.roleLabel() }}</span>
            @if (data(); as d) { · Actualizado {{ d.generatedAt | date: 'shortTime' }} }
          </p>
        </div>
        <div class="actions">
          <a *hasPermission="'movement:out'" class="btn btn-primary" routerLink="/scan" [queryParams]="{ mode: 'OUT' }">
            <app-icon name="arrowUp" [size]="16" /> Registrar salida</a>
          <a *hasPermission="'movement:in'" class="btn btn-ghost" routerLink="/scan" [queryParams]="{ mode: 'IN' }">
            <app-icon name="arrowDown" [size]="16" /> Registrar entrada</a>
          <button class="btn btn-ghost icon-btn" (click)="load()" [class.spin]="loading()" aria-label="Actualizar">
            <app-icon name="refresh" [size]="16" /></button>
        </div>
      </header>

      @if (error()) {
        <div class="alert danger">{{ error() }} <button class="link" (click)="load()">Reintentar</button></div>
      }

      @if (loading() && !data()) {
        <div class="kpis">@for (i of [1, 2, 3, 4]; track i) { <div class="skeleton kpi-sk"></div> }</div>
        <div class="grid"><div class="skeleton span-8 sk-lg"></div><div class="skeleton span-4 sk-lg"></div></div>
      } @else if (data(); as d) {

        <!-- ===== Indicadores ===== -->
        <div class="kpis">
          @if (d.stock; as s) {
            <app-kpi label="Productos activos" [value]="s.products" icon="box" tone="primary" link="/products" />
            <app-kpi label="Unidades en stock" [value]="s.units" icon="grid" tone="info" link="/products" />
            <app-kpi label="Stock bajo" [value]="s.low" icon="alert" tone="warn" link="/products" [query]="{ status: 'LOW' }" />
            <app-kpi label="Sin existencias" [value]="s.out" icon="x" tone="danger" link="/products" [query]="{ status: 'OUT' }" />
            <app-kpi label="Por comprar" [value]="s.toBuy" icon="cart" tone="warn" link="/products" [query]="{ status: 'REORDER' }" hint="unidades sugeridas" />
          }
          @if (d.movements; as m) {
            <app-kpi label="Entradas hoy" [value]="m.today.in" icon="arrowDown" tone="success" link="/movements" [query]="{ type: 'IN', from: today, to: today }" hint="unidades" />
            <app-kpi label="Salidas hoy" [value]="m.today.out" icon="arrowUp" tone="danger" link="/movements" [query]="{ type: 'OUT', from: today, to: today }" hint="unidades" />
          }
          @if (d.mine; as me) {
            <app-kpi label="Mis operaciones hoy" [value]="me.today.ops" icon="activity" tone="primary" link="/movements"
              [hint]="me.week.ops + ' en los últimos 7 días'" />
          }
          @if (d.users; as u) {
            <app-kpi label="Usuarios activos" [value]="u.active" icon="users" tone="info" link="/users"
              [hint]="u.locked + ' bloqueados'" />
          }
          @if (d.security; as sec) {
            <app-kpi label="Accesos fallidos (24 h)" [value]="sec.failedLogins24h" icon="shield"
              [tone]="sec.failedLogins24h > 0 ? 'warn' : 'success'" link="/audit" />
          }
        </div>

        <!-- ===== Gráficos ===== -->
        <div class="grid">
          @if (series(); as sd) {
            <article class="card span-8">
              <div class="card-h"><div><h3>Movimiento de los últimos 14 días</h3><p class="muted">Unidades que entran y salen</p></div></div>
              <div class="chart"><app-chart type="line" [data]="sd" [options]="lineOpts" /></div>
            </article>
          }
          @if (d.stock) {
            <article class="card span-4">
              <div class="card-h"><div><h3>Stock por categoría</h3><p class="muted">Unidades disponibles</p></div></div>
              @if (categories(); as cd) {
                <div class="chart"><app-chart type="doughnut" [data]="cd" [options]="donutOpts" /></div>
              } @else { <p class="empty muted">Aún no hay existencias registradas.</p> }
            </article>
          }
          @if (d.movements) {
            <article class="card span-4">
              <div class="card-h"><div><h3>Más consumidos</h3><p class="muted">Salidas, últimos 30 días</p></div></div>
              @if (topChart(); as tc) {
                <div class="chart sm"><app-chart type="bar" [data]="tc" [options]="barOpts" /></div>
              } @else { <p class="empty muted">Sin salidas en el periodo.</p> }
            </article>
            <article class="card span-4">
              <div class="card-h"><div><h3>Consumo por área</h3><p class="muted">Salidas, últimos 30 días</p></div></div>
              @if (deptChart(); as dc) {
                <div class="chart sm"><app-chart type="bar" [data]="dc" [options]="barOpts" /></div>
              } @else { <p class="empty muted">Sin salidas en el periodo.</p> }
            </article>
            <article class="card span-4">
              <div class="card-h"><div><h3>Escáner vs. manual</h3><p class="muted">Operaciones, últimos 30 días</p></div></div>
              @if (methodChart(); as mc) {
                <div class="chart sm"><app-chart type="doughnut" [data]="mc" [options]="donutOpts" /></div>
              } @else { <p class="empty muted">Sin operaciones en el periodo.</p> }
            </article>
          }
        </div>

        <!-- ===== Listas ===== -->
        <div class="grid">
          @if (d.stock; as s) {
            <article class="card span-7">
              <div class="card-h">
                <div><h3>Stock crítico</h3><p class="muted">Productos en o bajo el mínimo</p></div>
                <a class="link" routerLink="/products" [queryParams]="{ status: 'REORDER' }">Ver todo</a>
              </div>
              @if (s.critical.length) {
                <ul class="rows">
                  @for (c of s.critical; track c.id) {
                    <li>
                      <div class="grow">
                        <strong>{{ c.name }}</strong>
                        <small class="muted">{{ c.sku }}@if (c.brand) { · {{ c.brand }} }</small>
                        <div class="bar"><i [style.width.%]="pct(c)" [class]="c.status === 'OUT' ? 'danger' : 'warn'"></i></div>
                      </div>
                      <div class="end">
                        <span [class]="'badge ' + (c.status === 'OUT' ? 'danger' : 'warn')">
                          {{ c.status === 'OUT' ? 'Agotado' : c.stock + ' / mín ' + c.minStock }}</span>
                        @if (c.toBuy > 0) { <small class="muted">Comprar {{ c.toBuy | number }}</small> }
                      </div>
                    </li>
                  }
                </ul>
              } @else {
                <p class="empty ok"><app-icon name="check" [size]="18" /> Todo en orden: ningún producto bajo el mínimo.</p>
              }
            </article>
          }

          @if (d.movements; as m) {
            <article class="card span-5">
              <div class="card-h">
                <div><h3>Últimos movimientos</h3><p class="muted">{{ m.today.ops }} operaciones hoy</p></div>
                <a class="link" routerLink="/movements">Ver todo</a>
              </div>
              @if (m.recent.length) {
                <ul class="rows">
                  @for (x of m.recent; track x.id) {
                    <li>
                      <span [class]="'mv ' + typeTone(x.type)">
                        <app-icon [name]="x.type === 'IN' ? 'arrowDown' : x.type === 'OUT' ? 'arrowUp' : 'swap'" [size]="16" /></span>
                      <div class="grow">
                        <strong>{{ x.product }}</strong>
                        <small class="muted">{{ x.user }} · {{ x.department || x.reason }}</small>
                      </div>
                      <div class="end">
                        <b [class]="x.delta > 0 ? 'pos' : 'neg'">{{ x.delta > 0 ? '+' : '' }}{{ x.delta }}</b>
                        <small class="muted">{{ ago(x.createdAt) }}</small>
                      </div>
                    </li>
                  }
                </ul>
              } @else { <p class="empty muted">Todavía no hay movimientos.</p> }
            </article>
          }

          @if (d.security; as sec) {
            <article class="card span-7">
              <div class="card-h">
                <div><h3>Actividad de seguridad</h3>
                  <p class="muted">{{ sec.failedLogins24h }} accesos fallidos y {{ sec.denied24h }} denegados en 24 h</p></div>
                <a class="link" routerLink="/audit">Auditoría</a>
              </div>
              @if (sec.recent.length) {
                <ul class="rows">
                  @for (e of sec.recent; track e.id) {
                    <li>
                      <span [class]="'dot ' + secTone(e.action)"></span>
                      <div class="grow">
                        <strong>{{ secLabel(e.action) }}</strong>
                        <small class="muted">{{ e.email || 'sistema' }}@if (e.ip) { · {{ e.ip }} }</small>
                      </div>
                      <small class="muted">{{ ago(e.createdAt) }}</small>
                    </li>
                  }
                </ul>
              } @else { <p class="empty muted">Sin eventos de seguridad recientes.</p> }
            </article>
          }

          @if (d.users; as u) {
            <article class="card span-5">
              <div class="card-h">
                <div><h3>Usuarios</h3><p class="muted">{{ u.total }} registrados · {{ u.active }} activos</p></div>
                <a class="link" routerLink="/users">Gestionar</a>
              </div>
              @if (u.lockedList.length) {
                <p class="sub-h">Bloqueados por intentos fallidos</p>
                <ul class="rows">
                  @for (x of u.lockedList; track x.id) {
                    <li>
                      <span class="mv danger"><app-icon name="lock" [size]="16" /></span>
                      <div class="grow"><strong>{{ x.name }}</strong><small class="muted">{{ x.email }}</small></div>
                      <a class="btn btn-ghost sm-btn" routerLink="/users" [queryParams]="{ status: 'locked' }">Revisar</a>
                    </li>
                  }
                </ul>
              } @else {
                <p class="empty ok"><app-icon name="check" [size]="18" /> No hay usuarios bloqueados.</p>
              }
            </article>
          }
        </div>

        @if (!d.scope.stock && !d.scope.movements && !d.mine) {
          <div class="card empty muted">Tu rol no tiene indicadores asignados todavía.</div>
        }
        <p class="foot muted">Se actualiza automáticamente cada 60 segundos.</p>
      }
    </section>`,
  styles: [`
    .page { display: grid; gap: 20px; animation: fadeUp .35s ease; }
    .hero { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; }
    .hero h1 { font-size: 26px; } .hero p { margin: 6px 0 0; }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(215px, 1fr)); gap: 14px; }
    .kpi-sk { height: 86px; } .sk-lg { height: 340px; }
    .grid { display: grid; grid-template-columns: repeat(12, 1fr); gap: 16px; }
    .span-4 { grid-column: span 4; } .span-5 { grid-column: span 5; } .span-7 { grid-column: span 7; } .span-8 { grid-column: span 8; }
    @media (max-width: 1100px) { .span-4, .span-5, .span-7, .span-8 { grid-column: 1 / -1; } }
    .card-h { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 14px; }
    h3 { font-size: 16px; } .card-h p { margin: 2px 0 0; font-size: 13px; }
    .chart { height: 290px; } .chart.sm { height: 240px; }
    .link { color: var(--primary); font-weight: 600; font-size: 13px; background: none; border: 0; cursor: pointer; font-family: inherit; }
    .rows { list-style: none; margin: 0; padding: 0; }
    .rows li { display: flex; align-items: center; gap: 12px; padding: 12px 0; border-top: 1px solid var(--border); }
    .rows li:first-child { border-top: 0; }
    .grow { flex: 1; min-width: 0; display: grid; }
    .grow strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .grow small { font-size: 12px; }
    .end { display: grid; justify-items: end; gap: 2px; text-align: right; }
    .end small { font-size: 12px; }
    .bar { height: 6px; background: var(--surface-2); border-radius: 99px; margin-top: 7px; overflow: hidden; }
    .bar i { display: block; height: 100%; border-radius: 99px; transition: width .6s; min-width: 4px; }
    .bar i.warn { background: var(--warn); } .bar i.danger { background: var(--danger); }
    .mv { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; flex: none; }
    .mv.success { background: var(--success-soft); color: var(--success); }
    .mv.danger { background: var(--danger-soft); color: var(--danger); }
    .mv.info { background: var(--info-soft); color: var(--info); }
    .pos { color: var(--success); } .neg { color: var(--danger); }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--text-3); flex: none; }
    .dot.warn { background: var(--warn); } .dot.danger { background: var(--danger); } .dot.success { background: var(--success); }
    .empty { padding: 28px 8px; text-align: center; margin: 0; }
    .empty.ok { display: flex; align-items: center; justify-content: center; gap: 8px; color: var(--success); }
    .sub-h { margin: 0 0 4px; font-size: 12px; font-weight: 600; color: var(--text-3); text-transform: uppercase; letter-spacing: .06em; }
    .sm-btn { padding: 6px 12px; font-size: 12px; }
    .foot { text-align: center; font-size: 12px; margin: 4px 0 0; }
  `],
})
export class Dashboard {
  private api = inject(DashboardService);
  auth = inject(AuthService);

  readonly greet = greeting();
  readonly today = todayYmd();
  readonly ago = ago;

  data = signal<DashboardData | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);

  firstName = computed(() => this.auth.user()?.name.split(' ')[0] ?? '');

  series = computed<ChartData | null>(() => {
    const m = this.data()?.movements;
    if (!m) return null;
    return {
      labels: m.series.map((s) => shortDay(s.date)),
      datasets: [
        { label: 'Entradas', data: m.series.map((s) => s.in), borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,.15)', fill: true, tension: 0.35, pointRadius: 3 },
        { label: 'Salidas', data: m.series.map((s) => s.out), borderColor: '#f43f5e', backgroundColor: 'rgba(244,63,94,.12)', fill: true, tension: 0.35, pointRadius: 3 },
      ],
    };
  });

  categories = computed<ChartData | null>(() => {
    const rows = (this.data()?.stock?.byCategory ?? []).filter((c) => c.units > 0);
    return rows.length
      ? { labels: rows.map((r) => r.name), datasets: [{ data: rows.map((r) => r.units), backgroundColor: PALETTE, borderWidth: 0 }] }
      : null;
  });

  topChart = computed<ChartData | null>(() => {
    const rows = this.data()?.movements?.topProducts ?? [];
    return rows.length
      ? { labels: rows.map((r) => cut(r.name)), datasets: [{ label: 'Unidades', data: rows.map((r) => r.units), backgroundColor: '#6366f1', borderRadius: 8 }] }
      : null;
  });

  deptChart = computed<ChartData | null>(() => {
    const rows = this.data()?.movements?.byDepartment ?? [];
    return rows.length
      ? { labels: rows.map((r) => cut(r.name)), datasets: [{ label: 'Unidades', data: rows.map((r) => r.units), backgroundColor: '#22d3ee', borderRadius: 8 }] }
      : null;
  });

  methodChart = computed<ChartData | null>(() => {
    const m = this.data()?.movements?.methods;
    return m && m.scan + m.manual > 0
      ? { labels: ['Escáner', 'Manual'], datasets: [{ data: [m.scan, m.manual], backgroundColor: ['#6366f1', '#94a3b8'], borderWidth: 0 }] }
      : null;
  });

  readonly lineOpts = {
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { position: 'bottom', labels: { usePointStyle: true } } },
    scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { precision: 0 } } },
  };
  readonly donutOpts = { cutout: '68%', plugins: { legend: { position: 'bottom', labels: { usePointStyle: true } } } };
  readonly barOpts = {
    indexAxis: 'y',
    plugins: { legend: { display: false } },
    scales: { x: { beginAtZero: true, ticks: { precision: 0 } }, y: { grid: { display: false } } },
  };

  constructor() {
    this.load();
    timer(60_000, 60_000).pipe(takeUntilDestroyed()).subscribe(() => this.load(true));
  }

  load(silent = false) {
    if (!silent) this.loading.set(true);
    this.api.get().subscribe({
      next: (d) => { this.data.set(d); this.error.set(null); this.loading.set(false); },
      error: (e) => { this.error.set(errMsg(e)); this.loading.set(false); },
    });
  }

  pct(c: CriticalItem) {
    return c.minStock ? Math.min(100, Math.round((c.stock / c.minStock) * 100)) : 0;
  }
  typeTone(t: string) { return t === 'IN' ? 'success' : t === 'OUT' ? 'danger' : 'info'; }
  secLabel(a: string) { return SEC_LABEL[a] ?? a; }
  secTone(a: string) { return SEC_TONE[a] ?? ''; }
}