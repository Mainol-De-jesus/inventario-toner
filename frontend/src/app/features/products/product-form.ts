import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, OnInit, afterNextRender, computed, inject, input, output, signal,
} from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { errMsg } from '../../core/http-utils';
import { CatalogApi, ProductsApi } from '../../core/inventory.api';
import { Brand, Category, NewProduct, Product, UpdateProduct } from '../../core/inventory.models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon';

const UNITS = [
  { v: 'UNIDAD', l: 'Unidad' }, { v: 'CAJA', l: 'Caja' }, { v: 'PAQUETE', l: 'Paquete' }, { v: 'ROLLO', l: 'Rollo' },
];
const parsePrinters = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
const idOf = (x: { _id: string } | string) => (typeof x === 'string' ? x : x._id);

const integer = (c: AbstractControl): ValidationErrors | null => (Number.isInteger(c.value ?? 0) ? null : { int: true });
const qty = [Validators.min(0), Validators.max(1_000_000), integer];
const printersRule = (c: AbstractControl): ValidationErrors | null => {
  const l = parsePrinters(c.value ?? '');
  return l.length > 30 || l.some((x) => x.length > 60) ? { printers: true } : null;
};
const levels = (g: AbstractControl): ValidationErrors | null => {
  const min = Number(g.get('minStock')?.value ?? 0);
  const max = Number(g.get('maxStock')?.value ?? 0);
  return max > 0 && min > max ? { levels: true } : null;
};

@Component({
  selector: 'app-product-form',
  imports: [ReactiveFormsModule, RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="modal card" role="dialog" aria-modal="true" aria-labelledby="pf-title" (click)="$event.stopPropagation()">
        <header>
          <div>
            <h3 id="pf-title">{{ product() ? 'Editar producto' : 'Nuevo producto' }}</h3>
            @if (product(); as p) { <p class="muted">{{ p.sku }}</p> }
          </div>
          <button class="x" type="button" (click)="closed.emit()" aria-label="Cerrar"><app-icon name="x" /></button>
        </header>

        @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }

        @if (loading()) {
          <div class="skeleton sk"></div>
        } @else {
          @if (!brands().length || !categories().length) {
            <div class="alert danger">Faltan marcas o categorías activas. Créalas primero en <b>Catálogo</b>.</div>
          }
          @if (product(); as p) {
            <div class="stockbox">
              <div><small>Stock actual</small><strong>{{ p.stock }}</strong></div>
              <p class="muted">El stock solo cambia con movimientos (entradas, salidas y ajustes).
                @if (canAdjust) { <a routerLink="/scan" [queryParams]="{ mode: 'ADJUST' }" (click)="closed.emit()">Ir a ajustes</a> }</p>
            </div>
          }

          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="fgrid">
              <div class="field">
                <label for="pf-sku">SKU *</label>
                <div class="input-wrap"><input id="pf-sku" formControlName="sku" maxlength="40" placeholder="TON-HP-CF217A" /></div>
                @if (bad('sku')) { <small class="err">Obligatorio (2 a 40 caracteres)</small> }
              </div>
              <div class="field">
                <label for="pf-bc">Código de barras</label>
                <div class="input-wrap"><input id="pf-bc" formControlName="barcode" maxlength="64" placeholder="Escanéalo aquí" autocomplete="off" /></div>
                @if (bad('barcode')) { <small class="err">3 a 64 caracteres: letras, números y - . _ / +</small> }
              </div>
              <div class="field full">
                <label for="pf-name">Nombre *</label>
                <div class="input-wrap"><input id="pf-name" formControlName="name" maxlength="120" placeholder="Tóner HP 17A Negro" /></div>
                @if (bad('name')) { <small class="err">Obligatorio (2 a 120 caracteres)</small> }
              </div>
              <div class="field">
                <label for="pf-brand">Marca *</label>
                <div class="input-wrap">
                  <select id="pf-brand" formControlName="brand">
                    <option value="" disabled>Selecciona…</option>
                    @for (b of brandOpts(); track b._id) { <option [value]="b._id">{{ b.name }}</option> }
                  </select>
                </div>
                @if (bad('brand')) { <small class="err">Selecciona una marca</small> }
              </div>
              <div class="field">
                <label for="pf-cat">Categoría *</label>
                <div class="input-wrap">
                  <select id="pf-cat" formControlName="category">
                    <option value="" disabled>Selecciona…</option>
                    @for (c of categoryOpts(); track c._id) { <option [value]="c._id">{{ c.name }}</option> }
                  </select>
                </div>
                @if (bad('category')) { <small class="err">Selecciona una categoría</small> }
              </div>
              <div class="field">
                <label for="pf-model">Modelo</label>
                <div class="input-wrap"><input id="pf-model" formControlName="modelo" maxlength="80" placeholder="CF217A" /></div>
              </div>
              <div class="field">
                <label for="pf-unit">Unidad</label>
                <div class="input-wrap">
                  <select id="pf-unit" formControlName="unit">@for (u of units; track u.v) { <option [value]="u.v">{{ u.l }}</option> }</select>
                </div>
              </div>
              <div class="field">
                <label for="pf-min">Stock mínimo</label>
                <div class="input-wrap"><input id="pf-min" type="number" min="0" formControlName="minStock" /></div>
                @if (bad('minStock')) { <small class="err">Entero entre 0 y 1,000,000</small> }
              </div>
              <div class="field">
                <label for="pf-max">Stock máximo (0 = sin máximo)</label>
                <div class="input-wrap"><input id="pf-max" type="number" min="0" formControlName="maxStock" /></div>
                @if (bad('maxStock')) { <small class="err">Entero entre 0 y 1,000,000</small> }
              </div>
              <div class="field">
                <label for="pf-req">Cantidad requerida</label>
                <div class="input-wrap"><input id="pf-req" type="number" min="0" formControlName="requiredQty" /></div>
                <small class="muted">Nivel objetivo para calcular cuánto comprar.</small>
              </div>
              <div class="field">
                <label for="pf-loc">Ubicación</label>
                <div class="input-wrap"><input id="pf-loc" formControlName="location" maxlength="60" placeholder="Estante A-2" /></div>
              </div>
              <div class="field full">
                <label for="pf-pr">Impresoras compatibles (separadas por coma)</label>
                <div class="input-wrap"><input id="pf-pr" formControlName="printers" placeholder="LaserJet Pro M102, LaserJet Pro M130" /></div>
                @if (bad('printers')) { <small class="err">Máximo 30 impresoras de hasta 60 caracteres cada una</small> }
              </div>
              <div class="field full">
                <label for="pf-desc">Descripción</label>
                <div class="input-wrap"><textarea id="pf-desc" formControlName="description" maxlength="500"></textarea></div>
              </div>
            </div>
            @if (form.hasError('levels')) { <small class="err">El stock mínimo no puede superar al máximo</small> }

            <footer>
              <button class="btn btn-ghost" type="button" (click)="closed.emit()">Cancelar</button>
              <button class="btn btn-primary" type="submit" [disabled]="saving()">
                @if (saving()) { <span class="spinner"></span> Guardando… } @else { {{ product() ? 'Guardar cambios' : 'Crear producto' }} }
              </button>
            </footer>
          </form>
        }
      </div>
    </div>`,
  styles: [`
    .backdrop { position: fixed; inset: 0; z-index: 60; background: rgba(0,0,0,.6); display: grid; place-items: center; padding: 20px; animation: fadeUp .2s ease; }
    .modal { width: 100%; max-width: 720px; max-height: calc(100vh - 40px); overflow: auto; }
    header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 14px; }
    header p { margin: 2px 0 0; font-size: 13px; }
    .x { background: none; border: 0; color: var(--text-2); cursor: pointer; padding: 6px; border-radius: 8px; display: flex; }
    .x:hover { background: var(--surface-2); }
    .fgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; }
    .full { grid-column: 1 / -1; }
    footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 12px; }
    .sk { height: 320px; }
    .stockbox { display: flex; align-items: center; gap: 16px; padding: 12px 16px; margin-bottom: 16px; background: var(--surface-2); border-radius: 14px; }
    .stockbox small { display: block; font-size: 11px; color: var(--text-3); }
    .stockbox strong { font-size: 26px; line-height: 1.1; }
    .stockbox p { margin: 0; font-size: 12px; }
    .stockbox a { color: var(--primary); font-weight: 600; }
    @media (max-width: 600px) { .fgrid { grid-template-columns: 1fr; } }
  `],
})
export class ProductForm implements OnInit {
  product = input<Product | null>(null);
  saved = output<Product>();
  closed = output<void>();

  private api = inject(ProductsApi);
  private catalog = inject(CatalogApi);
  private toast = inject(ToastService);
  private injector = inject(Injector);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly units = UNITS;
  canAdjust = inject(AuthService).has('movement:adjust');

  brands = signal<Brand[]>([]);
  categories = signal<Category[]>([]);
  loading = signal(true);
  saving = signal(false);
  error = signal<string | null>(null);

  /** Si la marca o categoría actual está inactiva, se agrega para poder mostrarla. */
  brandOpts = computed(() => this.withCurrent(this.brands(), this.product()?.brand));
  categoryOpts = computed(() => this.withCurrent(this.categories(), this.product()?.category));

  form = inject(FormBuilder).nonNullable.group(
    {
      sku: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(40)]],
      barcode: ['', [Validators.pattern(/^[A-Za-z0-9\-._/+]{3,64}$/)]],
      name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
      brand: ['', Validators.required],
      category: ['', Validators.required],
      modelo: ['', Validators.maxLength(80)],
      unit: ['UNIDAD'],
      location: ['', Validators.maxLength(60)],
      description: ['', Validators.maxLength(500)],
      printers: ['', printersRule],
      minStock: [0 as number | null, qty],
      maxStock: [0 as number | null, qty],
      requiredQty: [0 as number | null, qty],
    },
    { validators: levels }
  );

  private original = { sku: '', barcode: '', name: '', brand: '', category: '', modelo: '', unit: 'UNIDAD', location: '',
    description: '', printers: [] as string[], minStock: 0, maxStock: 0, requiredQty: 0 };

  ngOnInit() {
    const p = this.product();
    if (p) {
      this.original = {
        sku: p.sku, barcode: p.barcode ?? '', name: p.name, brand: idOf(p.brand), category: idOf(p.category),
        modelo: p.modelo ?? '', unit: p.unit, location: p.location ?? '', description: p.description ?? '',
        printers: p.compatiblePrinters ?? [], minStock: p.minStock, maxStock: p.maxStock, requiredQty: p.requiredQty,
      };
      const o = this.original;
      this.form.patchValue({ ...o, printers: o.printers.join(', ') });
    }

    forkJoin({ b: this.catalog.brands(), c: this.catalog.categories() }).subscribe({
      next: ({ b, c }) => {
        this.brands.set(b);
        this.categories.set(c);
        this.loading.set(false);
        afterNextRender(() => this.host.nativeElement.querySelector<HTMLInputElement>('#pf-sku')?.focus(), { injector: this.injector });
      },
      error: (e) => { this.error.set(errMsg(e)); this.loading.set(false); },
    });
  }

  bad(name: string) {
    const c = this.form.get(name);
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  submit() {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.error.set(null);

    const v = this.form.getRawValue();
    const base = {
      sku: v.sku.trim(), name: v.name.trim(), brand: v.brand, category: v.category,
      modelo: v.modelo.trim(), unit: v.unit, location: v.location.trim(), description: v.description.trim(),
      compatiblePrinters: parsePrinters(v.printers),
      minStock: v.minStock ?? 0, maxStock: v.maxStock ?? 0, requiredQty: v.requiredQty ?? 0,
    };

    const p = this.product();
    if (!p) {
      const body: NewProduct = { ...base, barcode: v.barcode.trim() || undefined };
      for (const k of ['modelo', 'location', 'description'] as const) if (!body[k]) delete body[k];
      return this.send(this.api.create(body), 'Producto creado');
    }

    // Edición: solo se envía lo que cambió
    const o = this.original;
    const d: UpdateProduct = {};
    if (base.sku.toUpperCase() !== o.sku) d.sku = base.sku;
    if (base.name !== o.name) d.name = base.name;
    if (base.brand !== o.brand) d.brand = base.brand;
    if (base.category !== o.category) d.category = base.category;
    if (base.modelo !== o.modelo) d.modelo = base.modelo;
    if (base.unit !== o.unit) d.unit = base.unit;
    if (base.location !== o.location) d.location = base.location;
    if (base.description !== o.description) d.description = base.description;
    if (base.compatiblePrinters.join('\u0000') !== o.printers.join('\u0000')) d.compatiblePrinters = base.compatiblePrinters;
    if (base.minStock !== o.minStock) d.minStock = base.minStock;
    if (base.maxStock !== o.maxStock) d.maxStock = base.maxStock;
    if (base.requiredQty !== o.requiredQty) d.requiredQty = base.requiredQty;
    const bc = v.barcode.trim();
    if (bc !== o.barcode) d.barcode = bc || null;

    if (!Object.keys(d).length) {
      this.toast.info('No hay cambios que guardar');
      return this.closed.emit();
    }
    this.send(this.api.update(p._id, d), 'Producto actualizado');
  }

  private send(req: ReturnType<ProductsApi['create']>, okMsg: string) {
    this.saving.set(true);
    req.subscribe({
      next: (res) => { this.toast.success(okMsg); this.saved.emit(res); },
      error: (e) => { this.error.set(errMsg(e)); this.saving.set(false); },
    });
  }

  private withCurrent<T extends { _id: string; name: string }>(list: T[], cur?: { _id: string; name: string } | string) {
    if (!cur || typeof cur === 'string' || list.some((x) => x._id === cur._id)) return list;
    return [{ _id: cur._id, name: `${cur.name} (inactiva)` } as T, ...list];
  }
}