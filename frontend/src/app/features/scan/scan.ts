import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, input,
  linkedSignal, signal, viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { errMsg } from '../../core/http-utils';
import { MovementsApi, ProductsApi } from '../../core/inventory.api';
import { MovementPayload, MovementResult, MovementType, Product } from '../../core/inventory.models';
import { HasPermissionDirective } from '../../core/permission.directive';
import {
  loadDepartments, readSoundPref, rememberDepartment, saveSoundPref, tone, uuid,
} from '../../core/scan-utils';
import { ToastService } from '../../core/toast.service';
import { IconComponent, IconName } from '../../shared/icon';
import { ProductQuickCreate } from './product-quick-create';

type Via = 'SCAN' | 'MANUAL';
interface Line { product: Product; qty: number; via: Via; }

const MODES: { type: MovementType; label: string; perm: string; icon: IconName; tone: string; cta: string; done: string }[] = [
  { type: 'IN', label: 'Entrada', perm: 'movement:in', icon: 'arrowDown', tone: 'success', cta: 'Registrar entrada', done: 'Entrada registrada' },
  { type: 'OUT', label: 'Salida', perm: 'movement:out', icon: 'arrowUp', tone: 'danger', cta: 'Registrar salida', done: 'Salida registrada' },
  { type: 'ADJUST', label: 'Ajuste', perm: 'movement:adjust', icon: 'swap', tone: 'info', cta: 'Registrar ajuste', done: 'Ajuste registrado' },
];

const REASONS: Record<MovementType, { value: string; label: string }[]> = {
  IN: [
    { value: 'COMPRA', label: 'Compra' }, { value: 'DEVOLUCION', label: 'Devolución' },
    { value: 'DONACION', label: 'Donación' }, { value: 'OTRO', label: 'Otro' },
  ],
  OUT: [
    { value: 'CONSUMO', label: 'Consumo (cambio de tóner)' }, { value: 'ENTREGA', label: 'Entrega de equipo' },
    { value: 'REEMPLAZO', label: 'Reemplazo' }, { value: 'BAJA', label: 'Baja' }, { value: 'OTRO', label: 'Otro' },
  ],
  ADJUST: [
    { value: 'CONTEO', label: 'Conteo físico' }, { value: 'DANO', label: 'Daño o pérdida' },
    { value: 'CORRECCION', label: 'Corrección' }, { value: 'OTRO', label: 'Otro' },
  ],
};

@Component({
  selector: 'app-scan',
  imports: [ReactiveFormsModule, RouterLink, IconComponent, HasPermissionDirective, ProductQuickCreate],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'onDocKey($event)' },
  template: `
    <section class="page">
      <header class="head">
        <div>
          <h1>Escáner de movimientos</h1>
          <p class="muted">Escanea el código de barras o busca el producto para registrar el movimiento.</p>
        </div>
        <button class="btn btn-ghost" type="button" (click)="toggleSound()" [attr.aria-pressed]="sound()">
          <app-icon [name]="sound() ? 'volume' : 'volumeOff'" [size]="16" /> {{ sound() ? 'Sonido activado' : 'Sonido silenciado' }}
        </button>
      </header>

      @if (result(); as r) {
        <!-- ===== Resultado del lote ===== -->
        <article class="card done">
          <span class="okico"><app-icon name="check" [size]="30" /></span>
          <h2>{{ current().done }}</h2>
          <p class="muted">
            Lote {{ r.batchId.slice(0, 8) }} · {{ r.movements.length }} producto(s)
            @if (r.duplicated) { · Esta solicitud ya estaba registrada, no se aplicó dos veces }
          </p>

          <div class="scroll">
            <table class="tbl">
              <thead><tr><th>Producto</th><th class="num">Movimiento</th><th class="num">Stock</th></tr></thead>
              <tbody>
                @for (m of r.movements; track m._id) {
                  <tr>
                    <td><strong>{{ m.product.name }}</strong><small class="muted">{{ m.product.sku }}</small></td>
                    <td class="num"><b [class]="m.delta > 0 ? 'pos' : 'neg'">{{ m.delta > 0 ? '+' : '' }}{{ m.delta }}</b></td>
                    <td class="num">{{ m.stockBefore }} → <b>{{ m.stockAfter }}</b></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          @if (r.alerts.length) {
            <div class="alert-box">
              <h3><app-icon name="alert" [size]="18" /> Atención: stock bajo</h3>
              <ul>
                @for (a of r.alerts; track a.sku) {
                  <li>
                    <span><strong>{{ a.name }}</strong> <small class="muted">{{ a.sku }}</small></span>
                    <span>
                      <span [class]="'badge ' + (a.status === 'OUT' ? 'danger' : 'warn')">{{ a.status === 'OUT' ? 'Agotado' : a.stock + ' / mín ' + a.minStock }}</span>
                      @if (a.toBuy > 0) { <small class="muted"> · Comprar {{ a.toBuy }}</small> }
                    </span>
                  </li>
                }
              </ul>
            </div>
          }

          <div class="actions">
            <button class="btn btn-primary" type="button" (click)="newBatch()"><app-icon name="scan" [size]="16" /> Nuevo lote</button>
            <a *hasPermission="'movement:read'" class="btn btn-ghost" routerLink="/movements" [queryParams]="{ batch: r.batchId }">Ver movimientos</a>
          </div>
        </article>
      } @else {
        <div class="layout">
          <!-- ===== Columna principal ===== -->
          <div class="col">
            <div class="tabs" role="tablist" aria-label="Tipo de movimiento">
              @for (m of allowed(); track m.type) {
                <button type="button" role="tab" [class]="'tab ' + m.tone" [class.active]="type() === m.type"
                  [attr.aria-selected]="type() === m.type" [disabled]="lines().length > 0 && type() !== m.type"
                  (click)="setType(m.type)">
                  <app-icon [name]="m.icon" [size]="16" /> {{ m.label }}
                </button>
              }
            </div>
            @if (lines().length) { <small class="muted hint">Para cambiar el tipo, vacía o registra el lote actual.</small> }

            <article class="card scan-card">
              <div [class]="'scanbox ' + current().tone">
                <app-icon name="scan" [size]="26" />
                <input #scanInput [value]="code()" (input)="onCode($event)" (keydown.enter)="onScan()" (blur)="onBlur($event)"
                  placeholder="Escanea o escribe el código y presiona Enter" autocomplete="off" spellcheck="false"
                  aria-label="Código de barras" />
                @if (pending() > 0) { <span class="spinner dark"></span> } @else { <span class="ready"><i></i> Listo</span> }
              </div>

              @if (notFound(); as nf) {
                <div class="alert danger nf" role="alert">
                  <div><strong>Código no registrado:</strong> {{ nf }}</div>
                  @if (type() === 'IN' && canCreate()) {
                    <button class="btn btn-primary sm" type="button" (click)="creating.set(nf)">
                      <app-icon name="plus" [size]="14" /> Registrar producto</button>
                  } @else {
                    <small>Pide a Almacén o a un administrador que lo registre.</small>
                  }
                </div>
              }

              <div class="search">
                <div class="input-wrap">
                  <app-icon name="search" [size]="18" />
                  <input type="search" [value]="search()" (input)="onSearch($event)" autocomplete="off"
                    placeholder="Búsqueda manual: nombre, SKU, modelo o impresora…" aria-label="Buscar producto" />
                </div>
                @if (search().trim().length >= 2) {
                  <ul class="results">
                    @for (p of results(); track p._id) {
                      <li>
                        <button type="button" (click)="pick(p)">
                          <div><strong>{{ p.name }}</strong><small class="muted">{{ p.sku }} · {{ brandName(p) }}</small></div>
                          <span [class]="'badge ' + statusTone(p)">{{ p.stock }} en stock</span>
                        </button>
                      </li>
                    } @empty { <li class="none muted">Sin resultados</li> }
                  </ul>
                }
              </div>
            </article>

            <article class="card">
              <div class="card-h">
                <div><h3>Lote actual</h3>
                  <p class="muted">{{ lines().length }} producto(s) · {{ total() }} unidades</p></div>
                @if (lines().length) { <button class="link" type="button" (click)="clear()">Vaciar</button> }
              </div>

              @if (lines().length) {
                <ul class="items">
                  @for (l of lines(); track l.product._id) {
                    <li>
                      <div class="info">
                        <strong>{{ l.product.name }}</strong>
                        <small class="muted">{{ l.product.sku }} · {{ brandName(l.product) }}@if (l.product.modelo) { · {{ l.product.modelo }} }</small>
                        <small class="stk">Stock {{ l.product.stock }} → <b [class]="afterTone(l)">{{ after(l) }}</b>
                          <span class="via">{{ l.via === 'SCAN' ? 'escáner' : 'manual' }}</span></small>
                      </div>
                      <div class="stepper">
                        <button type="button" (click)="step(l.product._id, -1)" [attr.aria-label]="'Disminuir ' + l.product.name"><app-icon name="minus" [size]="14" /></button>
                        <input type="number" [value]="l.qty" (change)="setQty(l.product._id, $event)" (keydown.enter)="focusScan()"
                          [attr.aria-label]="'Cantidad de ' + l.product.name" />
                        <button type="button" (click)="step(l.product._id, 1)" [attr.aria-label]="'Aumentar ' + l.product.name"><app-icon name="plus" [size]="14" /></button>
                      </div>
                      <button class="rm" type="button" (click)="remove(l.product._id)" [attr.aria-label]="'Quitar ' + l.product.name"><app-icon name="trash" [size]="16" /></button>
                    </li>
                  }
                </ul>
              } @else {
                <div class="empty muted"><app-icon name="scan" [size]="36" /><p>Escanea un código de barras o busca un producto para empezar.</p></div>
              }
            </article>
          </div>

          <!-- ===== Detalles del movimiento ===== -->
          <aside class="col side">
            <article class="card">
              <h3 class="side-h">Detalles</h3>
              <form [formGroup]="form" novalidate>
                <div class="field">
                  <label for="reason">Motivo</label>
                  <div class="input-wrap">
                    <select id="reason" (change)="onReason($event)">
                      @for (r of reasons(); track r.value) { <option [value]="r.value" [selected]="r.value === reason()">{{ r.label }}</option> }
                    </select>
                  </div>
                </div>

                @if (type() === 'OUT') {
                  <div class="field">
                    <label for="dept">Área de destino *</label>
                    <div class="input-wrap"><input id="dept" formControlName="department" list="depts" placeholder="Ej.: Contabilidad" maxlength="80" autocomplete="off" /></div>
                    <datalist id="depts">@for (d of departments(); track d) { <option [value]="d"></option> }</datalist>
                  </div>
                  <div class="field">
                    <label for="printer">Impresora o equipo destino</label>
                    <div class="input-wrap"><input id="printer" formControlName="printer" placeholder="Ej.: LaserJet M130 - Piso 2" maxlength="80" /></div>
                  </div>
                  <div class="field">
                    <label for="recv">Recibe</label>
                    <div class="input-wrap"><input id="recv" formControlName="receivedBy" placeholder="Nombre de quien recibe" maxlength="80" /></div>
                  </div>
                }
                @if (type() === 'IN') {
                  <div class="field">
                    <label for="sup">Proveedor</label>
                    <div class="input-wrap"><input id="sup" formControlName="supplier" maxlength="80" /></div>
                  </div>
                }
                @if (type() !== 'ADJUST') {
                  <div class="field">
                    <label for="ref">Referencia (factura, orden o ticket)</label>
                    <div class="input-wrap"><input id="ref" formControlName="reference" maxlength="60" /></div>
                  </div>
                }
                <div class="field">
                  <label for="notes">Notas @if (type() === 'ADJUST' || reason() === 'OTRO') { * }</label>
                  <div class="input-wrap"><textarea id="notes" formControlName="notes" maxlength="300"
                    [placeholder]="type() === 'ADJUST' ? 'Justifica el ajuste (mín. 5 caracteres)' : 'Opcional'"></textarea></div>
                </div>

                <dl class="sum">
                  <div><dt>Productos</dt><dd>{{ lines().length }}</dd></div>
                  <div><dt>Unidades</dt><dd>{{ total() }}</dd></div>
                  <div><dt>Captura</dt><dd>{{ lines().length ? (method() === 'SCAN' ? 'Escáner' : 'Manual') : '—' }}</dd></div>
                </dl>

                @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }

                <button type="button" class="btn btn-primary btn-block" (click)="submit()" [disabled]="problems().length > 0 || sending()">
                  @if (sending()) { <span class="spinner"></span> Registrando… } @else { <app-icon [name]="current().icon" [size]="16" /> {{ current().cta }} }
                </button>
                @if (problems().length && lines().length) {
                  <ul class="todo">@for (p of problems(); track p) { <li>{{ p }}</li> }</ul>
                }
              </form>
            </article>
          </aside>
        </div>
      }
    </section>

    @if (creating(); as code) {
      <app-product-quick-create [barcode]="code" (created)="onCreated($event)" (closed)="creating.set(null); focusScan()" />
    }`,
  styles: [`
    .page { display: grid; gap: 18px; animation: fadeUp .35s ease; }
    .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
    .head h1 { font-size: 24px; } .head p { margin: 4px 0 0; }
    .layout { display: grid; grid-template-columns: minmax(0, 1fr) 370px; gap: 16px; align-items: start; }
    .col { display: grid; gap: 14px; min-width: 0; }
    .side { position: sticky; top: 76px; }
    @media (max-width: 1000px) { .layout { grid-template-columns: 1fr; } .side { position: static; } }

    .tabs { display: flex; gap: 8px; flex-wrap: wrap; }
    .tab { display: inline-flex; align-items: center; gap: 8px; padding: 10px 18px; border-radius: 12px; border: 1px solid var(--border);
      background: var(--surface); color: var(--text-2); font: inherit; font-weight: 600; cursor: pointer; transition: .2s; }
    .tab:hover:not([disabled]) { border-color: var(--primary); color: var(--text); }
    .tab[disabled] { opacity: .45; cursor: not-allowed; }
    .tab.active.success { background: var(--success-soft); border-color: var(--success); color: var(--success); }
    .tab.active.danger { background: var(--danger-soft); border-color: var(--danger); color: var(--danger); }
    .tab.active.info { background: var(--info-soft); border-color: var(--info); color: var(--info); }
    .hint { display: block; margin-top: -6px; }

    .scan-card { display: grid; gap: 14px; }
    .scanbox { display: flex; align-items: center; gap: 14px; padding: 4px 18px; border-radius: 16px; border: 2px solid var(--border);
      background: var(--surface-2); color: var(--text-3); transition: .2s; }
    .scanbox:focus-within { border-color: var(--primary); box-shadow: 0 0 0 5px var(--primary-soft); color: var(--primary); }
    .scanbox.success:focus-within { border-color: var(--success); box-shadow: 0 0 0 5px var(--success-soft); color: var(--success); }
    .scanbox.danger:focus-within { border-color: var(--danger); box-shadow: 0 0 0 5px var(--danger-soft); color: var(--danger); }
    .scanbox.info:focus-within { border-color: var(--info); box-shadow: 0 0 0 5px var(--info-soft); color: var(--info); }
    .scanbox input { flex: 1; min-width: 0; background: none; border: 0; outline: 0; font: inherit; font-size: 20px; font-weight: 600;
      color: var(--text); padding: 16px 0; letter-spacing: .02em; }
    .scanbox input::placeholder { font-size: 15px; font-weight: 400; color: var(--text-3); letter-spacing: 0; }
    .ready { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: var(--text-3); }
    .ready i { width: 8px; height: 8px; border-radius: 50%; background: var(--success); animation: pulse 1.6s infinite; }
    @keyframes pulse { 50% { opacity: .35; transform: scale(.8); } }
    .spinner.dark { border-color: var(--border); border-top-color: var(--primary); }
    .nf { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin: 0; }
    .sm { padding: 8px 12px; font-size: 13px; }

    .search { position: relative; }
    .results { position: absolute; left: 0; right: 0; top: calc(100% + 6px); z-index: 15; list-style: none; margin: 0; padding: 6px;
      background: var(--surface); border: 1px solid var(--border); border-radius: 14px; box-shadow: var(--shadow); max-height: 320px; overflow: auto; }
    .results button { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 12px;
      border-radius: 10px; background: none; border: 0; color: var(--text); font: inherit; text-align: left; cursor: pointer; }
    .results button:hover { background: var(--surface-2); }
    .results strong { display: block; } .results small { font-size: 12px; }
    .none { padding: 12px; text-align: center; }

    .card-h { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px; }
    h3 { font-size: 16px; } .card-h p { margin: 2px 0 0; font-size: 13px; }
    .link { color: var(--primary); font-weight: 600; font-size: 13px; background: none; border: 0; cursor: pointer; font-family: inherit; }
    .items { list-style: none; margin: 0; padding: 0; }
    .items li { display: flex; align-items: center; gap: 12px; padding: 14px 0; border-top: 1px solid var(--border); animation: fadeUp .2s ease; }
    .items li:first-child { border-top: 0; }
    .info { flex: 1; min-width: 0; display: grid; gap: 1px; }
    .info strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .info small { font-size: 12px; }
    .stk { color: var(--text-2); } .stk b.warn { color: var(--warn); } .stk b.neg { color: var(--danger); }
    .via { margin-left: 6px; padding: 1px 8px; border-radius: 99px; background: var(--surface-2); color: var(--text-3); font-size: 11px; }
    .stepper { display: flex; align-items: center; border: 1px solid var(--border); border-radius: 12px; overflow: hidden; background: var(--surface-2); }
    .stepper button { width: 36px; height: 40px; background: none; border: 0; color: var(--text); cursor: pointer; display: grid; place-items: center; }
    .stepper button:hover { background: var(--primary-soft); color: var(--primary); }
    .stepper input { width: 64px; height: 40px; text-align: center; background: none; border: 0; border-inline: 1px solid var(--border);
      color: var(--text); font: inherit; font-weight: 700; outline: 0; -moz-appearance: textfield; }
    .stepper input::-webkit-inner-spin-button, .stepper input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
    .rm { background: none; border: 0; color: var(--text-3); cursor: pointer; padding: 8px; border-radius: 10px; display: flex; }
    .rm:hover { background: var(--danger-soft); color: var(--danger); }
    .empty { display: grid; justify-items: center; gap: 6px; padding: 36px 8px; text-align: center; }
    .empty p { margin: 0; }

    .side-h { margin-bottom: 14px; }
    .sum { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 4px 0 14px; padding: 12px; background: var(--surface-2); border-radius: 12px; }
    .sum div { text-align: center; } dt { font-size: 11px; color: var(--text-3); } dd { margin: 0; font-weight: 700; font-size: 17px; }
    .todo { margin: 10px 0 0; padding-left: 18px; color: var(--warn); font-size: 12px; }

    .done { display: grid; justify-items: center; gap: 8px; text-align: center; padding: 32px 24px; max-width: 760px; margin: 0 auto; width: 100%; }
    .okico { width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; background: var(--success-soft); color: var(--success); animation: pop .4s ease; }
    @keyframes pop { from { transform: scale(.5); opacity: 0; } to { transform: none; opacity: 1; } }
    .done p { margin: 0; }
    .scroll { width: 100%; overflow-x: auto; margin-top: 12px; }
    .tbl { width: 100%; border-collapse: collapse; text-align: left; }
    .tbl th { font-size: 12px; color: var(--text-3); font-weight: 600; padding: 8px; }
    .tbl td { padding: 10px 8px; border-top: 1px solid var(--border); }
    .tbl td small { display: block; font-size: 12px; } .num { text-align: right !important; white-space: nowrap; }
    .pos { color: var(--success); } .neg { color: var(--danger); }
    .alert-box { width: 100%; text-align: left; padding: 14px 16px; border-radius: 14px; background: var(--warn-soft); border: 1px solid var(--warn); }
    .alert-box h3 { display: flex; align-items: center; gap: 8px; color: var(--warn); margin-bottom: 8px; font-size: 14px; }
    .alert-box ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .alert-box li { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; font-size: 13px; }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; margin-top: 12px; }
  `],
})
export class Scan {
  private auth = inject(AuthService);
  private productsApi = inject(ProductsApi);
  private movementsApi = inject(MovementsApi);
  private toast = inject(ToastService);
  private injector = inject(Injector);

  mode = input<string>(); // ?mode=IN|OUT|ADJUST (desde el dashboard)
  scanInput = viewChild<ElementRef<HTMLInputElement>>('scanInput');

  allowed = computed(() => MODES.filter((m) => this.auth.has(m.perm)));
  type = linkedSignal<MovementType>(() => {
    const ok = this.allowed();
    return ok.find((m) => m.type === this.mode())?.type ?? ok[0]?.type ?? 'IN';
  });
  current = computed(() => MODES.find((m) => m.type === this.type()) ?? MODES[0]);
  reasons = computed(() => REASONS[this.type()]);
  reason = linkedSignal(() => REASONS[this.type()][0].value);
  canCreate = computed(() => this.auth.has('product:create'));

  lines = signal<Line[]>([]);
  code = signal('');
  pending = signal(0);
  notFound = signal<string | null>(null);
  creating = signal<string | null>(null);
  sending = signal(false);
  error = signal<string | null>(null);
  result = signal<MovementResult | null>(null);
  sound = signal(readSoundPref());
  departments = signal(loadDepartments());
  search = signal('');
  private requestId = uuid();

  form = inject(FormBuilder).nonNullable.group({
    department: '', printer: '', receivedBy: '', supplier: '', reference: '', notes: '',
  });
  private values = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  results = toSignal(
    toObservable(this.search).pipe(
      debounceTime(250),
      distinctUntilChanged(),
      switchMap((q) =>
        q.trim().length < 2 ? of([] as Product[]) : this.productsApi.search(q.trim()).pipe(catchError(() => of([] as Product[])))
      )
    ),
    { initialValue: [] as Product[] }
  );

  total = computed(() => this.lines().reduce((a, l) => a + l.qty, 0));
  method = computed<Via>(() => (this.lines().length && this.lines().every((l) => l.via === 'SCAN') ? 'SCAN' : 'MANUAL'));

  problems = computed(() => {
    const out: string[] = [];
    const v = this.values();
    const notes = (v.notes ?? '').trim();
    if (!this.lines().length) out.push('Agrega al menos un producto');
    if (this.type() === 'OUT' && (v.department ?? '').trim().length < 2) out.push('Indica el área de destino');
    if (this.type() === 'OUT' && this.lines().some((l) => l.qty > l.product.stock)) out.push('Hay cantidades mayores al stock disponible');
    if (this.type() === 'ADJUST' && notes.length < 5) out.push('Escribe la justificación del ajuste (mín. 5 caracteres)');
    else if (this.reason() === 'OTRO' && !notes) out.push('Describe el motivo en las notas');
    return out;
  });

  constructor() {
    afterNextRender(() => this.focusScan());
  }

  // ---------- Foco y teclado ----------
  focusScan() {
    this.scanInput()?.nativeElement.focus();
  }

  onBlur(e: FocusEvent) {
    if (e.relatedTarget || this.creating() || this.result()) return; // el usuario fue a otro campo
    setTimeout(() => this.focusScan(), 0);
  }

  /** Si llega una tecla con un botón enfocado (ej.: el lector), redirige al campo de escaneo. */
  onDocKey(e: KeyboardEvent) {
    if (this.result() || this.creating() || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
    const tag = (document.activeElement as HTMLElement | null)?.tagName;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') this.focusScan();
  }

  // ---------- Escaneo ----------
  onCode(e: Event) {
    this.code.set((e.target as HTMLInputElement).value);
  }

  onScan() {
    const code = this.code().trim();
    this.code.set('');
    const el = this.scanInput()?.nativeElement;
    if (el) el.value = '';
    if (!code) return;

    this.notFound.set(null);
    this.error.set(null);

    const known = this.lines().find((l) => l.product.barcode === code || l.product.sku === code.toUpperCase());
    if (known) return this.step(known.product._id, 1);

    this.pending.update((n) => n + 1);
    this.productsApi.byBarcode(code).subscribe({
      next: (p) => {
        this.pending.update((n) => n - 1);
        this.addProduct(p, 'SCAN');
      },
      error: (e: HttpErrorResponse) => {
        this.pending.update((n) => n - 1);
        this.beep('error');
        if (e.status === 404) this.notFound.set(code);
        else this.toast.error(errMsg(e));
      },
    });
  }

  onCreated(p: Product) {
    this.creating.set(null);
    this.notFound.set(null);
    this.addProduct(p, 'SCAN');
    this.focusScan();
  }

  // ---------- Búsqueda manual ----------
  onSearch(e: Event) {
    this.search.set((e.target as HTMLInputElement).value);
  }
  pick(p: Product) {
    this.addProduct(p, 'MANUAL');
    this.search.set('');
    this.focusScan();
  }

  // ---------- Lote ----------
  setType(t: MovementType) {
    if (this.lines().length) return;
    this.type.set(t);
    this.notFound.set(null);
    this.error.set(null);
    this.focusScan();
  }

  addProduct(p: Product, via: Via) {
    if (this.lines().some((l) => l.product._id === p._id)) return this.step(p._id, 1);
    if (this.type() === 'OUT' && p.stock <= 0) {
      this.beep('error');
      this.toast.error(`${p.name}: sin existencias`);
      return;
    }
    this.lines.update((ls) => [{ product: p, qty: 1, via }, ...ls]);
    this.beep('ok');
  }

  step(id: string, delta: number) {
    const l = this.lines().find((x) => x.product._id === id);
    if (!l) return;
    this.apply(l, l.qty + delta, delta > 0 ? 1 : -1);
    if (delta > 0 && !(this.type() === 'OUT' && l.qty + delta > l.product.stock)) this.beep('ok');
    this.focusScan();
  }

  setQty(id: string, e: Event) {
    const input = e.target as HTMLInputElement;
    const l = this.lines().find((x) => x.product._id === id);
    if (!l) return;
    const n = Number(input.value);
    input.value = String(Number.isFinite(n) ? this.apply(l, n, 1) : l.qty); // refleja el valor ajustado
  }

  remove(id: string) {
    this.lines.update((ls) => ls.filter((l) => l.product._id !== id));
    this.focusScan();
  }

  clear() {
    this.lines.set([]);
    this.focusScan();
  }

  private apply(l: Line, wanted: number, dir: 1 | -1) {
    const next = this.clamp(l, wanted, dir);
    if (this.type() === 'OUT' && wanted > l.product.stock) {
      this.toast.info(`Solo hay ${l.product.stock} disponibles de ${l.product.name}`);
      this.beep('error');
    }
    this.lines.update((ls) => ls.map((x) => (x.product._id === l.product._id ? { ...x, qty: next } : x)));
    return next;
  }

  private clamp(l: Line, wanted: number, dir: 1 | -1) {
    const n = Math.trunc(wanted);
    const stock = l.product.stock;
    switch (this.type()) {
      case 'OUT': return Math.min(stock, Math.max(1, n || 1));
      case 'IN': return Math.min(100_000, Math.max(1, n || 1));
      default: { // AJUSTE: con signo, nunca 0 ni por debajo del stock disponible
        const v = Math.max(-stock, Math.min(100_000, n || dir));
        return v === 0 ? 1 : v;
      }
    }
  }

  after(l: Line) {
    return l.product.stock + (this.type() === 'OUT' ? -l.qty : l.qty);
  }
  afterTone(l: Line) {
    const a = this.after(l);
    if (a <= 0) return 'neg';
    return l.product.minStock > 0 && a <= l.product.minStock ? 'warn' : '';
  }
  brandName(p: Product) {
    return typeof p.brand === 'string' ? p.brand : p.brand?.name;
  }
  statusTone(p: Product) {
    return p.stockStatus === 'OUT' ? 'danger' : p.stockStatus === 'LOW' ? 'warn' : 'success';
  }
  onReason(e: Event) {
    this.reason.set((e.target as HTMLSelectElement).value);
  }

  // ---------- Registro ----------
  submit() {
    if (this.problems().length || this.sending()) return;
    this.sending.set(true);
    this.error.set(null);

    const v = this.form.getRawValue();
    const t = this.type();
    const clean = (s: string) => s.trim() || undefined;

    const payload: MovementPayload = {
      type: t,
      method: this.method(),
      reason: this.reason(),
      requestId: this.requestId, // el mismo id en los reintentos evita registrar dos veces
      items: this.lines().map((l) => ({ product: l.product._id, quantity: l.qty })),
      department: t === 'OUT' ? clean(v.department) : undefined,
      printer: t === 'OUT' ? clean(v.printer) : undefined,
      receivedBy: t === 'OUT' ? clean(v.receivedBy) : undefined,
      supplier: t === 'IN' ? clean(v.supplier) : undefined,
      reference: t !== 'ADJUST' ? clean(v.reference) : undefined,
      notes: clean(v.notes),
    };

    this.movementsApi.create(payload).subscribe({
      next: (r) => {
        if (t === 'OUT') this.departments.set(rememberDepartment(v.department));
        this.result.set(r);
        this.sending.set(false);
        this.beep('done');
      },
      error: (e) => {
        this.error.set(errMsg(e));
        this.sending.set(false);
        this.beep('error');
      },
    });
  }

  newBatch() {
    this.lines.set([]);
    this.form.reset();
    this.result.set(null);
    this.error.set(null);
    this.notFound.set(null);
    this.search.set('');
    this.requestId = uuid();
    afterNextRender(() => this.focusScan(), { injector: this.injector });
  }

  toggleSound() {
    this.sound.update((s) => !s);
    saveSoundPref(this.sound());
    this.focusScan();
  }

  private beep(kind: 'ok' | 'error' | 'done') {
    if (this.sound()) tone(kind);
  }
}