import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, inject, input, output, signal,
} from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { errMsg } from '../../core/http-utils';
import { CatalogApi, ProductsApi } from '../../core/inventory.api';
import { Brand, Category, NewProduct, Product } from '../../core/inventory.models';
import { IconComponent } from '../../shared/icon';

const levels = (g: AbstractControl): ValidationErrors | null => {
  const min = Number(g.get('minStock')?.value ?? 0);
  const max = Number(g.get('maxStock')?.value ?? 0);
  return max > 0 && min > max ? { levels: true } : null;
};

@Component({
  selector: 'app-product-quick-create',
  imports: [ReactiveFormsModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="modal card" role="dialog" aria-modal="true" aria-labelledby="qc-title" (click)="$event.stopPropagation()">
        <header>
          <div><h3 id="qc-title">Registrar producto nuevo</h3>
            <p class="muted">Código escaneado: <b>{{ barcode() }}</b></p></div>
          <button class="x" type="button" (click)="closed.emit()" aria-label="Cerrar"><app-icon name="x" /></button>
        </header>

        @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }

        @if (loading()) {
          <div class="skeleton sk"></div>
        } @else {
          @if (!brands().length || !categories().length) {
            <div class="alert danger">Faltan marcas o categorías. Ejecuta <code>npm run seed:catalog</code> en el backend o créalas primero.</div>
          }
          <form [formGroup]="form" (keydown.enter)="$event.preventDefault()" novalidate>
            <div class="fgrid">
              <div class="field">
                <label for="qc-sku">SKU *</label>
                <div class="input-wrap"><input id="qc-sku" formControlName="sku" placeholder="TON-HP-CF217A" maxlength="40" /></div>
                @if (bad('sku')) { <small class="err">Obligatorio (2 a 40 caracteres)</small> }
              </div>
              <div class="field">
                <label for="qc-model">Modelo</label>
                <div class="input-wrap"><input id="qc-model" formControlName="modelo" placeholder="CF217A" maxlength="80" /></div>
              </div>
              <div class="field full">
                <label for="qc-name">Nombre *</label>
                <div class="input-wrap"><input id="qc-name" formControlName="name" placeholder="Tóner HP 17A Negro" maxlength="120" /></div>
                @if (bad('name')) { <small class="err">Obligatorio (2 a 120 caracteres)</small> }
              </div>
              <div class="field">
                <label for="qc-brand">Marca *</label>
                <div class="input-wrap">
                  <select id="qc-brand" formControlName="brand">
                    <option value="" disabled>Selecciona…</option>
                    @for (b of brands(); track b._id) { <option [value]="b._id">{{ b.name }}</option> }
                  </select>
                </div>
                @if (bad('brand')) { <small class="err">Selecciona una marca</small> }
              </div>
              <div class="field">
                <label for="qc-cat">Categoría *</label>
                <div class="input-wrap">
                  <select id="qc-cat" formControlName="category">
                    <option value="" disabled>Selecciona…</option>
                    @for (c of categories(); track c._id) { <option [value]="c._id">{{ c.name }}</option> }
                  </select>
                </div>
                @if (bad('category')) { <small class="err">Selecciona una categoría</small> }
              </div>
              <div class="field">
                <label for="qc-min">Stock mínimo</label>
                <div class="input-wrap"><input id="qc-min" type="number" min="0" formControlName="minStock" /></div>
              </div>
              <div class="field">
                <label for="qc-max">Stock máximo (0 = sin máximo)</label>
                <div class="input-wrap"><input id="qc-max" type="number" min="0" formControlName="maxStock" /></div>
              </div>
              <div class="field">
                <label for="qc-req">Cantidad requerida</label>
                <div class="input-wrap"><input id="qc-req" type="number" min="0" formControlName="requiredQty" /></div>
              </div>
              <div class="field full">
                <label for="qc-pr">Impresoras compatibles (separadas por coma)</label>
                <div class="input-wrap"><input id="qc-pr" formControlName="printers" placeholder="LaserJet Pro M102, LaserJet Pro M130" maxlength="600" /></div>
              </div>
            </div>
            @if (form.hasError('levels')) { <small class="err">El stock mínimo no puede superar al máximo</small> }
          </form>
        }

        <footer>
          <button class="btn btn-ghost" type="button" (click)="closed.emit()">Cancelar</button>
          <button class="btn btn-primary" type="button" (click)="submit()" [disabled]="loading() || saving()">
            @if (saving()) { <span class="spinner"></span> Guardando… } @else { Guardar y agregar al lote }
          </button>
        </footer>
      </div>
    </div>`,
  styles: [`
    .backdrop { position: fixed; inset: 0; z-index: 60; background: rgba(0,0,0,.6); display: grid; place-items: center; padding: 20px; animation: fadeUp .2s ease; }
    .modal { width: 100%; max-width: 640px; max-height: calc(100vh - 40px); overflow: auto; }
    header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 14px; }
    header p { margin: 2px 0 0; font-size: 13px; }
    .x { background: none; border: 0; color: var(--text-2); cursor: pointer; padding: 6px; border-radius: 8px; display: flex; }
    .x:hover { background: var(--surface-2); }
    .fgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; }
    .full { grid-column: 1 / -1; }
    footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 8px; }
    .sk { height: 260px; }
    code { background: var(--surface-2); padding: 1px 6px; border-radius: 6px; }
    @media (max-width: 560px) { .fgrid { grid-template-columns: 1fr; } }
  `],
})
export class ProductQuickCreate {
  barcode = input.required<string>();
  created = output<Product>();
  closed = output<void>();

  private catalog = inject(CatalogApi);
  private products = inject(ProductsApi);
  private injector = inject(Injector);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  brands = signal<Brand[]>([]);
  categories = signal<Category[]>([]);
  loading = signal(true);
  saving = signal(false);
  error = signal<string | null>(null);

  form = inject(FormBuilder).nonNullable.group(
    {
      sku: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(40)]],
      name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
      brand: ['', Validators.required],
      category: ['', Validators.required],
      modelo: ['', Validators.maxLength(80)],
      minStock: [0, [Validators.min(0), Validators.max(1_000_000)]],
      maxStock: [0, [Validators.min(0), Validators.max(1_000_000)]],
      requiredQty: [0, [Validators.min(0), Validators.max(1_000_000)]],
      printers: ['', Validators.maxLength(600)],
    },
    { validators: levels }
  );

  constructor() {
    forkJoin({ b: this.catalog.brands(), c: this.catalog.categories() }).subscribe({
      next: ({ b, c }) => {
        this.brands.set(b);
        this.categories.set(c);
        this.loading.set(false);
        afterNextRender(
          () => this.host.nativeElement.querySelector<HTMLInputElement>('input[formControlName="sku"]')?.focus(),
          { injector: this.injector }
        );
      },
      error: (e) => {
        this.error.set(errMsg(e));
        this.loading.set(false);
      },
    });
  }

  bad(name: 'sku' | 'name' | 'brand' | 'category') {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || c.dirty);
  }

  submit() {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.saving.set(true);
    this.error.set(null);

    const v = this.form.getRawValue();
    const body: NewProduct = {
      sku: v.sku.trim(),
      barcode: this.barcode(),
      name: v.name.trim(),
      brand: v.brand,
      category: v.category,
      modelo: v.modelo.trim() || undefined,
      compatiblePrinters: v.printers.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 30),
      minStock: v.minStock ?? 0,
      maxStock: v.maxStock ?? 0,
      requiredQty: v.requiredQty ?? 0,
    };

    this.products.create(body).subscribe({
      next: (p) => this.created.emit(p),
      error: (e) => {
        this.error.set(errMsg(e));
        this.saving.set(false);
      },
    });
  }
}