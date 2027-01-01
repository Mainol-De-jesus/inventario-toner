import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { errMsg } from '../../core/http-utils';
import { CatalogApi, ProductsApi } from '../../core/inventory.api';
import { Brand, Category, Page, Product } from '../../core/inventory.models';
import { ToastService } from '../../core/toast.service';
import { ConfirmService } from '../../shared/confirm';
import { IconComponent } from '../../shared/icon';
import { ProductForm } from './product-form';

const OID = /^[a-f\d]{24}$/i;
const STATUS_TABS = [
  { v: '', label: 'Todos' }, { v: 'REORDER', label: 'A reponer' }, { v: 'LOW', label: 'Stock bajo' },
  { v: 'OUT', label: 'Agotados' }, { v: 'OVER', label: 'Exceso' },
];
const STATUS_VIEW: Record<string, { label: string; tone: string }> = {
  OUT: { label: 'Agotado', tone: 'danger' }, LOW: { label: 'Bajo', tone: 'warn' },
  OVER: { label: 'Exceso', tone: 'info' }, OK: { label: 'Normal', tone: 'success' },
};

@Component({
  selector: 'app-products',
  imports: [RouterLink, DecimalPipe, IconComponent, ProductForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="head">
        <div>
          <h1>Productos</h1>
          <p class="muted">{{ data() ? (data()!.total | number) + ' resultado(s)' : 'Cargando…' }}</p>
        </div>
        <div class="actions">
          @if (canCreate) {
            <button class="btn btn-primary" type="button" (click)="editing.set('new')"><app-icon name="plus" [size]="16" /> Nuevo producto</button>
          }
          @if (canScan) {
            <a class="btn btn-ghost" routerLink="/scan"><app-icon name="scan" [size]="16" /> Escáner</a>
          }
        </div>
      </header>

      <article class="card filters">
        <div class="input-wrap grow2">
          <app-icon name="search" [size]="18" />
          <input type="search" [value]="searchText()" (input)="onSearch($event)" autocomplete="off"
            placeholder="Buscar por nombre, SKU, código, modelo o impresora…" aria-label="Buscar productos" />
        </div>
        <div class="input-wrap">
          <select (change)="setParam('brand', val($event))" aria-label="Marca">
            <option value="" [selected]="!f().brand">Todas las marcas</option>
            @for (b of brands(); track b._id) { <option [value]="b._id" [selected]="b._id === f().brand">{{ b.name }}</option> }
          </select>
        </div>
        <div class="input-wrap">
          <select (change)="setParam('category', val($event))" aria-label="Categoría">
            <option value="" [selected]="!f().category">Todas las categorías</option>
            @for (c of categories(); track c._id) { <option [value]="c._id" [selected]="c._id === f().category">{{ c.name }}</option> }
          </select>
        </div>
        <div class="input-wrap">
          <select (change)="setParam('active', val($event))" aria-label="Estado del registro">
            <option value="" [selected]="!f().active">Activos</option>
            <option value="false" [selected]="f().active === 'false'">Inactivos</option>
            <option value="all" [selected]="f().active === 'all'">Todos</option>
          </select>
        </div>
        <div class="input-wrap">
          <select (change)="setParam('sort', val($event))" aria-label="Ordenar">
            <option value="name" [selected]="f().sort === 'name'">Nombre (A–Z)</option>
            <option value="stock" [selected]="f().sort === 'stock'">Menor stock primero</option>
            <option value="recent" [selected]="f().sort === 'recent'">Más recientes</option>
          </select>
        </div>
      </article>

      <div class="bar">
        <div class="seg" role="group" aria-label="Estado de stock">
          @for (s of statusTabs; track s.v) {
            <button type="button" [class.on]="f().status === s.v" (click)="setParam('status', s.v)">{{ s.label }}</button>
          }
        </div>
        @if (hasFilters()) { <button class="link" type="button" (click)="clear()">Limpiar filtros</button> }
      </div>

      @if (error()) { <div class="alert danger">{{ error() }} <button class="link" type="button" (click)="refresh()">Reintentar</button></div> }

      <article class="card tcard">
        <div class="scroll">
          <table class="tbl">
            <thead>
              <tr>
                <th>Producto</th><th>Marca</th><th>Categoría</th><th class="num">Stock</th><th>Estado</th>
                <th class="num">Mín / Máx</th><th>Ubicación</th><th class="num">Acciones</th>
              </tr>
            </thead>
            <tbody>
              @if (loading() && !data()) {
                @for (i of [1, 2, 3, 4, 5]; track i) { <tr><td colspan="8"><div class="skeleton sk-row"></div></td></tr> }
              } @else {
                @for (p of data()?.items ?? []; track p._id) {
                  <tr [class.off]="!p.isActive">
                    <td>
                      <div class="pname">
                        <strong>{{ p.name }}</strong>
                        <small class="muted">{{ p.sku }}@if (p.modelo) { · {{ p.modelo }} }@if (p.barcode) { · <span class="mono">{{ p.barcode }}</span> }</small>
                        @if (p.compatiblePrinters.length) {
                          <small class="muted ell" [title]="p.compatiblePrinters.join(', ')">Compatible: {{ p.compatiblePrinters.slice(0, 2).join(', ') }}@if (p.compatiblePrinters.length > 2) { +{{ p.compatiblePrinters.length - 2 }} }</small>
                        }
                      </div>
                    </td>
                    <td>{{ brandName(p) }}</td>
                    <td>{{ catName(p) }}</td>
                    <td class="num"><b class="big">{{ p.stock | number }}</b></td>
                    <td>
                      @if (!p.isActive) { <span class="badge">Inactivo</span> }
                      @else {
                        <span [class]="'badge ' + view(p).tone">{{ view(p).label }}</span>
                        @if (p.toBuy > 0) { <small class="buy">Comprar {{ p.toBuy | number }}</small> }
                      }
                    </td>
                    <td class="num muted">{{ p.minStock }} / {{ p.maxStock || '—' }}</td>
                    <td>{{ p.location || '—' }}</td>
                    <td class="num">
                      <div class="row-actions">
                        @if (canUpdate) {
                          <button type="button" class="ib" (click)="editing.set(p)" [attr.aria-label]="'Editar ' + p.name" title="Editar"><app-icon name="edit" [size]="16" /></button>
                        }
                        @if (p.isActive && canDelete) {
                          <button type="button" class="ib danger" (click)="deactivate(p)" [disabled]="p.stock > 0"
                            [attr.aria-label]="'Desactivar ' + p.name"
                            [title]="p.stock > 0 ? 'Solo se puede desactivar con stock en 0' : 'Desactivar'"><app-icon name="power" [size]="16" /></button>
                        }
                        @if (!p.isActive && canUpdate) {
                          <button type="button" class="ib ok" (click)="reactivate(p)" [attr.aria-label]="'Reactivar ' + p.name" title="Reactivar"><app-icon name="refresh" [size]="16" /></button>
                        }
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="8">
                    <div class="empty">
                      <app-icon name="box" [size]="38" />
                      <p>{{ hasFilters() ? 'No hay productos con esos filtros.' : 'Aún no hay productos registrados.' }}</p>
                      @if (hasFilters()) { <button class="btn btn-ghost" type="button" (click)="clear()">Limpiar filtros</button> }
                      @else if (canCreate) { <button class="btn btn-primary" type="button" (click)="editing.set('new')">Registrar el primero</button> }
                    </div>
                  </td></tr>
                }
              }
            </tbody>
          </table>
        </div>

        @if (data(); as d) {
          @if (pages() > 1) {
            <footer class="pager">
              <span class="muted">Página {{ d.page }} de {{ pages() }}</span>
              <div>
                <button class="btn btn-ghost icon-btn" type="button" (click)="go(d.page - 1)" [disabled]="d.page <= 1" aria-label="Página anterior"><app-icon name="chevL" [size]="16" /></button>
                <button class="btn btn-ghost icon-btn" type="button" (click)="go(d.page + 1)" [disabled]="d.page >= pages()" aria-label="Página siguiente"><app-icon name="chevR" [size]="16" /></button>
              </div>
            </footer>
          }
        }
      </article>
    </section>

    @if (editing(); as e) {
      <app-product-form [product]="e === 'new' ? null : e" (saved)="onSaved()" (closed)="editing.set(null)" />
    }`,
  styles: [`
    .page { display: grid; gap: 16px; animation: fadeUp .35s ease; }
    .head { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap; }
    .head h1 { font-size: 24px; } .head p { margin: 4px 0 0; }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; }
    .filters { display: grid; grid-template-columns: 2fr repeat(4, 1fr); gap: 10px; padding: 14px; }
    .filters .input-wrap { min-width: 0; } .filters .input-wrap input, .filters .input-wrap select { padding: 11px 0; }
    @media (max-width: 1100px) { .filters { grid-template-columns: 1fr 1fr; } .grow2 { grid-column: 1 / -1; } }
    .bar { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .seg { display: inline-flex; padding: 4px; gap: 4px; background: var(--surface); border: 1px solid var(--border); border-radius: 14px; flex-wrap: wrap; }
    .seg button { padding: 8px 14px; border: 0; border-radius: 10px; background: none; color: var(--text-2); font: inherit; font-weight: 600; cursor: pointer; transition: .2s; }
    .seg button:hover { color: var(--text); } .seg button.on { background: var(--primary-soft); color: var(--primary); }
    .link { color: var(--primary); font-weight: 600; font-size: 13px; background: none; border: 0; cursor: pointer; font-family: inherit; }
    .tcard { padding: 0; overflow: hidden; }
    .scroll { overflow-x: auto; }
    .tbl { width: 100%; border-collapse: collapse; min-width: 880px; }
    .tbl th { text-align: left; font-size: 12px; font-weight: 600; color: var(--text-3); padding: 14px 16px; background: var(--surface-2); white-space: nowrap; }
    .tbl td { padding: 12px 16px; border-top: 1px solid var(--border); vertical-align: middle; }
    .tbl tbody tr:hover { background: color-mix(in srgb, var(--surface-2) 55%, transparent); }
    .tbl tr.off { opacity: .6; }
    .num { text-align: right !important; white-space: nowrap; }
    .pname { display: grid; gap: 1px; max-width: 360px; } .pname small { font-size: 12px; }
    .ell { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .mono { font-family: ui-monospace, Consolas, monospace; }
    .big { font-size: 16px; } .buy { display: block; margin-top: 3px; font-size: 11px; color: var(--text-3); }
    .row-actions { display: inline-flex; gap: 4px; }
    .ib { width: 34px; height: 34px; display: grid; place-items: center; border-radius: 10px; border: 0; background: none; color: var(--text-2); cursor: pointer; transition: .15s; }
    .ib:hover:not([disabled]) { background: var(--primary-soft); color: var(--primary); }
    .ib.danger:hover:not([disabled]) { background: var(--danger-soft); color: var(--danger); }
    .ib.ok:hover { background: var(--success-soft); color: var(--success); }
    .ib[disabled] { opacity: .35; cursor: not-allowed; }
    .sk-row { height: 38px; border: 0; }
    .empty { display: grid; justify-items: center; gap: 10px; padding: 48px 12px; color: var(--text-3); text-align: center; } .empty p { margin: 0; }
    .pager { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-top: 1px solid var(--border); }
    .pager div { display: flex; gap: 8px; }
  `],
})
export class Products {
  private api = inject(ProductsApi);
  private catalog = inject(CatalogApi);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private auth = inject(AuthService);

  readonly statusTabs = STATUS_TABS;
  readonly canCreate = this.auth.has('product:create');
  readonly canUpdate = this.auth.has('product:update');
  readonly canDelete = this.auth.has('product:delete');
  readonly canScan = this.auth.hasAny('movement:in', 'movement:out', 'movement:adjust');

  brands = signal<Brand[]>([]);
  categories = signal<Category[]>([]);
  data = signal<Page<Product> | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);
  editing = signal<Product | 'new' | null>(null);
  private reload = signal(0);

  private qp = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  /** Filtros leídos de la URL y validados (los valores inválidos se ignoran). */
  f = computed(() => {
    const q = this.qp();
    const pick = (k: string, ok: string[]) => { const v = q.get(k) ?? ''; return ok.includes(v) ? v : ''; };
    const id = (k: string) => { const v = q.get(k) ?? ''; return OID.test(v) ? v : ''; };
    return {
      search: (q.get('search') ?? '').slice(0, 60),
      brand: id('brand'),
      category: id('category'),
      status: pick('status', ['REORDER', 'LOW', 'OUT', 'OVER']),
      active: pick('active', ['false', 'all']),
      sort: pick('sort', ['name', 'stock', 'recent']) || 'name',
      page: Math.max(1, Math.floor(Number(q.get('page'))) || 1),
    };
  });

  hasFilters = computed(() => {
    const f = this.f();
    return !!(f.search || f.brand || f.category || f.status || f.active);
  });
  pages = computed(() => {
    const d = this.data();
    return d ? Math.max(1, Math.ceil(d.total / d.limit)) : 1;
  });

  searchText = linkedSignal(() => this.f().search);

  constructor() {
    this.catalog.brands(true).subscribe((b) => this.brands.set(b));
    this.catalog.categories(true).subscribe((c) => this.categories.set(c));

    toObservable(computed(() => ({ f: this.f(), r: this.reload() })))
      .pipe(
        tap(() => { this.loading.set(true); this.error.set(null); }),
        switchMap(({ f }) =>
          this.api.list({ ...f, limit: 20 }).pipe(catchError((e) => { this.error.set(errMsg(e)); return of(null); }))
        ),
        takeUntilDestroyed()
      )
      .subscribe((res) => {
        this.loading.set(false);
        if (!res) return;
        this.data.set(res);
        // Si la página quedó vacía (p. ej. tras desactivar el último), vuelve a la última
        if (!res.items.length && res.page > 1) this.go(Math.max(1, Math.ceil(res.total / res.limit)));
      });

    toObservable(this.searchText)
      .pipe(
        debounceTime(300),
        map((v) => v.trim()),
        distinctUntilChanged(),
        filter((v) => v !== this.f().search),
        takeUntilDestroyed()
      )
      .subscribe((v) => this.setParam('search', v));
  }

  val(e: Event) { return (e.target as HTMLInputElement | HTMLSelectElement).value; }
  onSearch(e: Event) { this.searchText.set(this.val(e)); }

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
      queryParams: { search: null, brand: null, category: null, status: null, active: null, sort: null, page: null },
      queryParamsHandling: 'merge',
    });
  }
  refresh() { this.reload.update((n) => n + 1); }

  onSaved() {
    this.editing.set(null);
    this.refresh();
  }

  async deactivate(p: Product) {
    if (p.stock > 0) return;
    const ok = await this.confirm.ask({
      title: 'Desactivar producto',
      message: `«${p.name}» dejará de aparecer en el escáner y en las listas. Podrás reactivarlo cuando quieras.`,
      confirmText: 'Desactivar',
      tone: 'danger',
    });
    if (!ok) return;
    this.api.deactivate(p._id).subscribe({
      next: () => { this.toast.success('Producto desactivado'); this.refresh(); },
      error: (e) => this.toast.error(errMsg(e)),
    });
  }

  reactivate(p: Product) {
    this.api.update(p._id, { isActive: true }).subscribe({
      next: () => { this.toast.success('Producto reactivado'); this.refresh(); },
      error: (e) => this.toast.error(errMsg(e)),
    });
  }

  brandName(p: Product) { return typeof p.brand === 'string' ? p.brand : p.brand?.name; }
  catName(p: Product) { return typeof p.category === 'string' ? p.category : p.category?.name; }
  view(p: Product) { return STATUS_VIEW[p.stockStatus] ?? STATUS_VIEW['OK']; }
}