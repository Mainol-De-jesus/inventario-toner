import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { errMsg } from '../../core/http-utils';
import { CatalogApi } from '../../core/inventory.api';
import { Brand, CatalogKind, Category, CategoryKind } from '../../core/inventory.models';
import { ToastService } from '../../core/toast.service';
import { ConfirmService } from '../../shared/confirm';
import { IconComponent, IconName } from '../../shared/icon';

type Item = Brand | Category;
const KINDS: { v: CategoryKind; l: string }[] = [
  { v: 'CONSUMIBLE', l: 'Consumible' }, { v: 'EQUIPO', l: 'Equipo' }, { v: 'ACCESORIO', l: 'Accesorio' },
];
const KIND_LABEL: Record<CategoryKind, string> = { CONSUMIBLE: 'Consumible', EQUIPO: 'Equipo', ACCESORIO: 'Accesorio' };

@Component({
  selector: 'app-catalog-panel',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (canManage()) {
      <div class="add">
        <div class="input-wrap grow">
          <input [value]="newName()" (input)="newName.set(val($event))" (keydown.enter)="add()" maxlength="60"
            [placeholder]="kind() === 'brand' ? 'Nueva marca (ej.: Brother)' : 'Nueva categoría (ej.: Tóner)'" [attr.aria-label]="'Nombre de la ' + label()" />
        </div>
        @if (kind() === 'category') {
          <div class="input-wrap kind">
            <select (change)="newKind.set(asKind($event))" aria-label="Tipo de categoría">
              @for (k of kinds; track k.v) { <option [value]="k.v" [selected]="k.v === newKind()">{{ k.l }}</option> }
            </select>
          </div>
        }
        <button class="btn btn-primary" type="button" (click)="add()" [disabled]="saving() || newName().trim().length < 2">
          <app-icon name="plus" [size]="16" /> Agregar
        </button>
      </div>
    }

    <div class="tools">
      <div class="input-wrap grow">
        <app-icon name="search" [size]="16" />
        <input type="search" [value]="search()" (input)="search.set(val($event))" placeholder="Filtrar…" aria-label="Filtrar" />
      </div>
      <label class="chk"><input type="checkbox" [checked]="showInactive()" (change)="showInactive.set(!showInactive())" /> Mostrar inactivas</label>
    </div>

    @if (loading()) {
      <div class="skeleton sk"></div>
    } @else if (error()) {
      <div class="alert danger">{{ error() }} <button class="link" type="button" (click)="load()">Reintentar</button></div>
    } @else {
      <ul class="list">
        @for (i of visible(); track i._id) {
          <li [class.off]="!i.isActive">
            @if (editing() === i._id) {
              <div class="input-wrap grow sm">
                <input [value]="draftName()" (input)="draftName.set(val($event))" (keydown.enter)="saveEdit(i)" (keydown.escape)="editing.set(null)"
                  maxlength="60" aria-label="Nombre" />
              </div>
              @if (kind() === 'category') {
                <div class="input-wrap sm">
                  <select (change)="draftKind.set(asKind($event))" aria-label="Tipo">
                    @for (k of kinds; track k.v) { <option [value]="k.v" [selected]="k.v === draftKind()">{{ k.l }}</option> }
                  </select>
                </div>
              }
              <button class="ib ok" type="button" (click)="saveEdit(i)" aria-label="Guardar" title="Guardar"><app-icon name="check" [size]="16" /></button>
              <button class="ib" type="button" (click)="editing.set(null)" aria-label="Cancelar" title="Cancelar"><app-icon name="x" [size]="16" /></button>
            } @else {
              <div class="grow"><strong>{{ i.name }}</strong>@if (kindLabel(i); as k) { <span class="badge info">{{ k }}</span> }</div>
              <span [class]="'badge ' + (i.isActive ? 'success' : '')">{{ i.isActive ? 'Activa' : 'Inactiva' }}</span>
              @if (canManage()) {
                <button class="ib" type="button" (click)="startEdit(i)" [attr.aria-label]="'Editar ' + i.name" title="Editar"><app-icon name="edit" [size]="16" /></button>
                <button class="ib" type="button" (click)="toggle(i)" [attr.aria-label]="(i.isActive ? 'Desactivar ' : 'Reactivar ') + i.name"
                  [title]="i.isActive ? 'Desactivar' : 'Reactivar'"><app-icon [name]="i.isActive ? 'power' : 'refresh'" [size]="16" /></button>
                <button class="ib danger" type="button" (click)="remove(i)" [attr.aria-label]="'Eliminar ' + i.name" title="Eliminar"><app-icon name="trash" [size]="16" /></button>
              }
            }
          </li>
        } @empty {
          <li class="none muted">{{ items().length ? 'Sin coincidencias.' : 'Todavía no hay registros.' }}</li>
        }
      </ul>
    }`,
  styles: [`
    :host { display: block; }
    .add, .tools { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 14px; }
    .grow { flex: 1; min-width: 160px; } .kind { min-width: 150px; }
    .input-wrap.sm input, .input-wrap.sm select { padding: 9px 0; }
    .chk { display: inline-flex; align-items: center; gap: 8px; color: var(--text-2); font-size: 13px; cursor: pointer; }
    .list { list-style: none; margin: 0; padding: 0; }
    .list li { display: flex; align-items: center; gap: 10px; padding: 12px 4px; border-top: 1px solid var(--border); }
    .list li:first-child { border-top: 0; }
    li.off .grow strong { color: var(--text-3); text-decoration: line-through; }
    li .grow { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .ib { width: 34px; height: 34px; display: grid; place-items: center; border-radius: 10px; border: 0; background: none; color: var(--text-2); cursor: pointer; transition: .15s; }
    .ib:hover { background: var(--primary-soft); color: var(--primary); }
    .ib.danger:hover { background: var(--danger-soft); color: var(--danger); }
    .ib.ok { color: var(--success); } .ib.ok:hover { background: var(--success-soft); color: var(--success); }
    .none { justify-content: center; padding: 28px 0 !important; }
    .sk { height: 220px; }
    .link { color: var(--primary); font-weight: 600; background: none; border: 0; cursor: pointer; font-family: inherit; }
  `],
})
export class CatalogPanel implements OnInit {
  kind = input.required<CatalogKind>();

  private api = inject(CatalogApi);
  private auth = inject(AuthService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  readonly kinds = KINDS;
  items = signal<Item[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);
  saving = signal(false);
  search = signal('');
  showInactive = signal(false);
  newName = signal('');
  newKind = signal<CategoryKind>('CONSUMIBLE');
  editing = signal<string | null>(null);
  draftName = signal('');
  draftKind = signal<CategoryKind>('CONSUMIBLE');

  canManage = computed(() => this.auth.has(this.kind() === 'brand' ? 'brand:manage' : 'category:manage'));
  label = computed(() => (this.kind() === 'brand' ? 'marca' : 'categoría'));
  visible = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.items().filter((i) => (this.showInactive() || i.isActive) && (!q || i.name.toLowerCase().includes(q)));
  });

  ngOnInit() { this.load(); }

  load() {
    this.loading.set(true);
    this.error.set(null);
    this.api.list(this.kind(), true).subscribe({
      next: (r) => { this.items.set(r); this.loading.set(false); },
      error: (e) => { this.error.set(errMsg(e)); this.loading.set(false); },
    });
  }

  val(e: Event) { return (e.target as HTMLInputElement | HTMLSelectElement).value; }
  asKind(e: Event) { return this.val(e) as CategoryKind; }
  kindLabel(i: Item): string | null { return 'kind' in i ? KIND_LABEL[i.kind] : null; }

  add() {
    const name = this.newName().trim();
    if (name.length < 2 || this.saving()) return;
    this.saving.set(true);
    const body = this.kind() === 'category' ? { name, kind: this.newKind() } : { name };
    this.api.create(this.kind(), body).subscribe({
      next: () => { this.toast.success(`Se agregó la ${this.label()} «${name}»`); this.newName.set(''); this.saving.set(false); this.load(); },
      error: (e) => { this.toast.error(errMsg(e)); this.saving.set(false); },
    });
  }

  startEdit(i: Item) {
    this.editing.set(i._id);
    this.draftName.set(i.name);
    this.draftKind.set('kind' in i ? i.kind : 'CONSUMIBLE');
  }

  saveEdit(i: Item) {
    const name = this.draftName().trim();
    if (name.length < 2) return this.toast.error('El nombre debe tener al menos 2 caracteres');
    const body: Record<string, unknown> = { name };
    if (this.kind() === 'category') body['kind'] = this.draftKind();
    this.api.update(this.kind(), i._id, body).subscribe({
      next: () => { this.editing.set(null); this.toast.success('Cambios guardados'); this.load(); },
      error: (e) => this.toast.error(errMsg(e)),
    });
  }

  toggle(i: Item) {
    this.api.update(this.kind(), i._id, { isActive: !i.isActive }).subscribe({
      next: () => { this.toast.success(i.isActive ? 'Desactivada' : 'Reactivada'); this.load(); },
      error: (e) => this.toast.error(errMsg(e)),
    });
  }

  async remove(i: Item) {
    const ok = await this.confirm.ask({
      title: `Eliminar ${this.label()}`,
      message: `Se eliminará «${i.name}». Si tiene productos asociados no se podrá eliminar y conviene desactivarla.`,
      confirmText: 'Eliminar',
      tone: 'danger',
    });
    if (!ok) return;
    this.api.remove(this.kind(), i._id).subscribe({
      next: () => { this.toast.success('Eliminada'); this.load(); },
      error: (e) => this.toast.error(errMsg(e)),
    });
  }
}

@Component({
  selector: 'app-catalog',
  imports: [IconComponent, CatalogPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header>
        <h1>Catálogo</h1>
        <p class="muted">Marcas y categorías disponibles para clasificar productos.</p>
      </header>

      <div class="tabs" role="tablist">
        @for (t of tabs(); track t.id) {
          <button type="button" role="tab" [class.on]="tab() === t.id" [attr.aria-selected]="tab() === t.id" (click)="tab.set(t.id)">
            <app-icon [name]="t.icon" [size]="16" /> {{ t.label }}
          </button>
        }
      </div>

      <article class="card">
        @if (tab() === 'brand') { <app-catalog-panel kind="brand" /> }
        @else { <app-catalog-panel kind="category" /> }
      </article>
    </section>`,
  styles: [`
    .page { display: grid; gap: 16px; max-width: 820px; animation: fadeUp .35s ease; }
    h1 { font-size: 24px; } header p { margin: 4px 0 0; }
    .tabs { display: flex; gap: 8px; }
    .tabs button { display: inline-flex; align-items: center; gap: 8px; padding: 10px 18px; border-radius: 12px; border: 1px solid var(--border);
      background: var(--surface); color: var(--text-2); font: inherit; font-weight: 600; cursor: pointer; transition: .2s; }
    .tabs button:hover { color: var(--text); border-color: var(--primary); }
    .tabs button.on { background: var(--primary-soft); border-color: var(--primary); color: var(--primary); }
  `],
})
export class Catalog {
  private auth = inject(AuthService);

  tabs = computed<{ id: CatalogKind; label: string; icon: IconName }[]>(() =>
    [
      { id: 'brand' as const, label: 'Marcas', icon: 'tag' as const, perm: 'brand:read' },
      { id: 'category' as const, label: 'Categorías', icon: 'grid' as const, perm: 'category:read' },
    ].filter((t) => this.auth.has(t.perm))
  );
  tab = linkedSignal<CatalogKind>(() => this.tabs()[0]?.id ?? 'brand');
}