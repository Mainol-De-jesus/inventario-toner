import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { errMsg } from '../../core/http-utils';
import { ROLE_LABELS } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { PermDef, PermGroup, RoleRow, RolesApi } from '../../core/users.api';
import { ConfirmService } from '../../shared/confirm';
import { IconComponent } from '../../shared/icon';
import { Modal } from '../../shared/modal';

@Component({
  selector: 'app-roles',
  imports: [IconComponent, Modal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-head">
        <div><h1>Roles y permisos</h1><p class="muted">Define qué puede ver y hacer cada rol. Los cambios se aplican en la siguiente acción de cada usuario.</p></div>
        @if (canManage) { <button class="btn btn-primary" type="button" (click)="openCreate()"><app-icon name="plus" [size]="16" /> Nuevo rol</button> }
      </header>
      @if (error()) { <div class="alert danger">{{ error() }} <button class="link" type="button" (click)="load()">Reintentar</button></div> }
      @if (loading()) {
        <div class="layout"><div class="skeleton sk-a"></div><div class="skeleton sk-b"></div></div>
      } @else if (roles().length) {
        <div class="layout">
          <aside class="list">
            @for (r of roles(); track r._id) {
              <button type="button" class="role" [class.on]="r._id === selectedId()" (click)="select(r._id)">
                <div class="top"><strong>{{ label(r.name) }}</strong>@if (r.isSystem) { <span class="badge info">Sistema</span> }</div>
                <small class="muted">{{ r.description || 'Sin descripción' }}</small>
                <div class="meta"><span title="Usuarios con este rol"><app-icon name="users" [size]="13" /> {{ r.userCount }}</span>
                  <span title="Permisos"><app-icon name="shield" [size]="13" /> {{ r.permissions.length }}/{{ total() }}</span></div>
              </button>
            }
          </aside>
          @if (selected(); as r) {
            <div class="editor">
              <article class="card head">
                <div class="grow">
                  <h2>{{ label(r.name) }}</h2>
                  @if (readOnly()) { <p class="muted">{{ r.description || 'Sin descripción' }}</p> }
                  @else { <div class="input-wrap desc"><input [value]="draftDesc()" (input)="draftDesc.set(val($event))" maxlength="120" placeholder="Descripción del rol" aria-label="Descripción" /></div> }
                </div>
                @if (canManage && !r.isSystem) {
                  <button class="btn btn-ghost danger-btn" type="button" (click)="remove(r)" [disabled]="r.userCount > 0"
                    [title]="r.userCount > 0 ? 'Reasigna a sus usuarios antes de eliminarlo' : 'Eliminar rol'">
                    <app-icon name="trash" [size]="16" /> Eliminar
                  </button>
                }
              </article>
              @if (readOnlyReason(); as reason) { <div class="note"><app-icon name="lock" [size]="16" /> {{ reason }}</div> }
              @for (g of groups(); track g.key) {
                <article class="card grp">
                  <div class="gh">
                    <h3>{{ g.label }}</h3><span class="muted">{{ count(g) }}/{{ g.permissions.length }}</span>
                    @if (!readOnly()) { <span class="gl"><button class="link" type="button" (click)="setGroup(g, true)">Todos</button> · <button class="link" type="button" (click)="setGroup(g, false)">Ninguno</button></span> }
                  </div>
                  @for (p of g.permissions; track p.key) {
                    <div class="prow">
                      <button type="button" class="sw" role="switch" [attr.aria-checked]="draft().has(p.key)" [attr.aria-label]="p.label"
                        [disabled]="readOnly() || !canToggle(p.key)" (click)="toggle(p.key)"></button>
                      <div class="ptxt"><strong>{{ p.label }}</strong><small class="muted mono">{{ p.key }}</small>
                        @if (reqLabels(p).length) { <small class="muted">Requiere: {{ reqLabels(p).join(', ') }}</small> }
                      </div>
                    </div>
                  }
                </article>
              }
              @if (dirty()) {
                <div class="savebar" role="status"><span>Tienes cambios sin guardar</span><div>
                  <button class="btn btn-ghost" type="button" (click)="discard()">Descartar</button>
                  <button class="btn btn-primary" type="button" (click)="save()" [disabled]="saving()">
                    @if (saving()) { <span class="spinner"></span> Guardando… } @else { Guardar cambios }
                  </button>
                </div></div>
              }
            </div>
          }
        </div>
      } @else if (!error()) { <div class="card empty-state"><app-icon name="shield" [size]="38" /><p>No hay roles disponibles.</p></div> }
    </section>
    @if (creating()) {
      <app-modal title="Nuevo rol" [width]="480" (closed)="creating.set(false)">
        @if (createError()) { <div class="alert danger" role="alert">{{ createError() }}</div> }
        <div class="field"><label for="nr-n">Nombre *</label>
          <div class="input-wrap"><input id="nr-n" [value]="newName()" (input)="newName.set(val($event))" maxlength="30" placeholder="Ej.: SUPERVISOR TI" autocomplete="off" /></div>
          <small class="muted">3 a 30 caracteres. Se guarda en mayúsculas.</small>
        </div>
        <div class="field"><label for="nr-d">Descripción</label>
          <div class="input-wrap"><input id="nr-d" [value]="newDesc()" (input)="newDesc.set(val($event))" maxlength="120" autocomplete="off" /></div>
        </div>
        <p class="muted" style="margin:0 0 14px;font-size:13px">Se crea sin permisos. Luego los activas en la matriz.</p>
        <div class="foot">
          <button class="btn btn-ghost" type="button" (click)="creating.set(false)">Cancelar</button>
          <button class="btn btn-primary" type="button" (click)="create()" [disabled]="creatingBusy() || newName().trim().length < 3">
            @if (creatingBusy()) { <span class="spinner"></span> Creando… } @else { Crear rol }
          </button>
        </div>
      </app-modal>
    }
  `,
  styles: [`
    .page { display: grid; gap: 16px; animation: fadeUp .35s ease; }
    .link { color: var(--primary); font-weight: 600; font-size: 13px; background: none; border: 0; cursor: pointer; font-family: inherit; padding: 0; }
    .layout { display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: 16px; align-items: start; }
    @media (max-width: 960px) { .layout { grid-template-columns: 1fr; } }
    .sk-a { height: 320px; } .sk-b { height: 520px; }
    .list { display: grid; gap: 10px; position: sticky; top: 76px; }
    @media (max-width: 960px) { .list { position: static; } }
    .role { text-align: left; display: grid; gap: 6px; padding: 14px 16px; background: var(--surface); color: var(--text); border: 1px solid var(--border); border-radius: 14px; cursor: pointer; }
    .role.on { border-color: var(--primary); box-shadow: 0 0 0 2px var(--primary-soft); }
    .top, .meta { display: flex; align-items: center; gap: 8px; } .meta { justify-content: space-between; font-size: 12px; color: var(--text-3); }
    .editor { display: grid; gap: 14px; min-width: 0; }
    .head { display: flex; align-items: center; gap: 14px; } .head h2 { font-size: 18px; margin-bottom: 8px; }
    .grow { flex: 1; min-width: 0; } .desc { max-width: 520px; }
    .danger-btn { color: var(--danger); }
    .note { display: flex; align-items: center; gap: 8px; padding: 12px 14px; border-radius: 12px; background: var(--surface-2); color: var(--text-2); }
    .grp { padding: 16px; } .gh { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
    .gh h3 { font-size: 15px; } .gl { margin-left: auto; }
    .prow { display: flex; align-items: center; gap: 12px; padding: 11px 0; border-top: 1px solid var(--border); }
    .ptxt { display: grid; gap: 2px; } .ptxt strong { font-size: 13px; } .ptxt small { font-size: 11px; }
    .sw { position: relative; width: 42px; height: 24px; border-radius: 99px; background: var(--border); border: 0; cursor: pointer; transition: .2s; flex: none; }
    .sw::after { content: ''; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: .2s; }
    .sw[aria-checked='true'] { background: var(--primary); } .sw[aria-checked='true']::after { transform: translateX(18px); }
    .sw[disabled] { opacity: .45; cursor: not-allowed; }
    .savebar { position: sticky; bottom: 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 12px 16px; border-radius: 14px; background: var(--surface); border: 1px solid var(--primary); box-shadow: var(--shadow); }
    .savebar div, .foot { display: flex; justify-content: flex-end; gap: 10px; }
  `],
})
export class Roles {
  private api = inject(RolesApi);
  private auth = inject(AuthService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  readonly canManage = this.auth.has('role:manage');
  private me = computed(() => this.auth.user());
  private viewerIsAdmin = computed(() => this.me()?.role === 'ADMIN');
  private mine = computed(() => new Set(this.me()?.permissions ?? []));
  roles = signal<RoleRow[]>([]);
  groups = signal<PermGroup[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);
  selectedId = signal<string | null>(null);
  draft = signal<ReadonlySet<string>>(new Set());
  draftDesc = signal('');
  saving = signal(false);
  creating = signal(false);
  creatingBusy = signal(false);
  createError = signal<string | null>(null);
  newName = signal('');
  newDesc = signal('');

  selected = computed(() => this.roles().find((r) => r._id === this.selectedId()) ?? null);
  total = computed(() => this.groups().reduce((sum, group) => sum + group.permissions.length, 0));
  private defs = computed(() => new Map(this.groups().flatMap((g) => g.permissions).map((p) => [p.key, p] as const)));
  private dependents = computed(() => {
    const map = new Map<string, string[]>();
    for (const p of this.defs().values()) {
      for (const required of p.requires ?? []) map.set(required, [...(map.get(required) ?? []), p.key]);
    }
    return map;
  });
  readOnlyReason = computed(() => {
    const role = this.selected();
    if (!role) return null;
    if (role.name === 'ADMIN') return 'El rol ADMIN siempre tiene todos los permisos y no se puede modificar.';
    if (!this.canManage) return 'Tu rol solo puede consultar los permisos.';
    if (!this.viewerIsAdmin() && role.name === this.me()?.role) return 'No puedes editar tu propio rol.';
    return null;
  });
  readOnly = computed(() => !!this.readOnlyReason());
  dirty = computed(() => {
    const role = this.selected();
    return !!role && !this.readOnly() && (!this.samePerms(role) || this.draftDesc().trim() !== (role.description ?? ''));
  });

  constructor() { this.load(); }
  val(e: Event) { return (e.target as HTMLInputElement).value; }
  label(name: string) { return ROLE_LABELS[name] ?? name; }
  count(group: PermGroup) { return group.permissions.filter((p) => this.draft().has(p.key)).length; }
  reqLabels(permission: PermDef) { return (permission.requires ?? []).map((key) => this.defs().get(key)?.label ?? key); }
  canToggle(key: string) { return this.viewerIsAdmin() || this.draft().has(key) || this.mine().has(key); }
  private samePerms(role: RoleRow) {
    const draft = this.draft();
    return draft.size === role.permissions.length && role.permissions.every((p) => draft.has(p));
  }
  load(keep?: string | null) {
    if (!this.roles().length) this.loading.set(true);
    this.error.set(null);
    forkJoin({ roles: this.api.list(), groups: this.api.catalog() }).subscribe({
      next: ({ roles, groups }) => {
        this.roles.set(roles);
        this.groups.set(groups);
        this.apply(roles.find((r) => r._id === (keep ?? this.selectedId())) ?? roles[0] ?? null);
        this.loading.set(false);
      },
      error: (e) => { this.error.set(errMsg(e)); this.loading.set(false); },
    });
  }
  private apply(role: RoleRow | null) {
    this.selectedId.set(role?._id ?? null);
    this.draft.set(new Set(role?.permissions ?? []));
    this.draftDesc.set(role?.description ?? '');
  }
  async select(id: string) {
    if (id === this.selectedId()) return;
    if (this.dirty()) {
      const ok = await this.confirm.ask({
        title: 'Cambios sin guardar',
        message: 'Si cambias de rol se perderán los cambios que no guardaste.',
        confirmText: 'Descartar y continuar', tone: 'danger',
      });
      if (!ok) return;
    }
    this.apply(this.roles().find((r) => r._id === id) ?? null);
  }
  discard() { this.apply(this.selected()); }
  private closure(key: string, acc = new Set<string>()): Set<string> {
    if (acc.has(key)) return acc;
    acc.add(key);
    for (const required of this.defs().get(key)?.requires ?? []) this.closure(required, acc);
    return acc;
  }
  private drop(set: Set<string>, key: string) {
    if (!set.delete(key)) return;
    for (const dependent of this.dependents().get(key) ?? []) this.drop(set, dependent);
  }
  toggle(key: string) {
    if (this.readOnly()) return;
    const next = new Set(this.draft());
    if (next.has(key)) this.drop(next, key);
    else {
      const need = [...this.closure(key)].filter((k) => !next.has(k));
      if (!this.viewerIsAdmin() && need.some((k) => !this.mine().has(k))) {
        this.toast.info('No puedes otorgar permisos que tu rol no tiene');
        return;
      }
      need.forEach((k) => next.add(k));
      const extra = need.filter((k) => k !== key).map((k) => this.defs().get(k)?.label ?? k);
      if (extra.length) this.toast.info(`También se activó: ${extra.join(', ')}`);
    }
    this.draft.set(next);
  }
  setGroup(group: PermGroup, on: boolean) {
    if (this.readOnly()) return;
    const next = new Set(this.draft());
    for (const permission of group.permissions) {
      if (!on) { this.drop(next, permission.key); continue; }
      const need = [...this.closure(permission.key)];
      if (this.viewerIsAdmin() || need.every((key) => next.has(key) || this.mine().has(key))) need.forEach((key) => next.add(key));
    }
    this.draft.set(next);
  }
  save() {
    const role = this.selected();
    if (!role || !this.dirty() || this.saving()) return;
    const body: { permissions?: string[]; description?: string } = {};
    if (!this.samePerms(role)) body.permissions = [...this.draft()];
    const description = this.draftDesc().trim();
    if (description !== (role.description ?? '')) body.description = description;
    this.saving.set(true);
    this.api.update(role._id, body).subscribe({
      next: () => { this.toast.success('Rol actualizado'); this.saving.set(false); this.load(role._id); },
      error: (e) => { this.toast.error(errMsg(e)); this.saving.set(false); },
    });
  }
  openCreate() {
    this.newName.set('');
    this.newDesc.set('');
    this.createError.set(null);
    this.creating.set(true);
  }
  create() {
    const name = this.newName().trim();
    if (name.length < 3 || this.creatingBusy()) return;
    this.creatingBusy.set(true);
    this.createError.set(null);
    this.api.create({ name, description: this.newDesc().trim() || undefined, permissions: [] }).subscribe({
      next: (role) => {
        this.creating.set(false);
        this.creatingBusy.set(false);
        this.toast.success(`Rol «${role.name}» creado. Activa sus permisos y guarda.`);
        this.load(role._id);
      },
      error: (e) => { this.createError.set(errMsg(e)); this.creatingBusy.set(false); },
    });
  }
  async remove(role: RoleRow) {
    const ok = await this.confirm.ask({
      title: 'Eliminar rol', message: `Se eliminará el rol «${role.name}». Esta acción no se puede deshacer.`,
      confirmText: 'Eliminar', tone: 'danger',
    });
    if (!ok) return;
    this.api.remove(role._id).subscribe({
      next: () => { this.toast.success('Rol eliminado'); this.selectedId.set(null); this.load(); },
      error: (e) => this.toast.error(errMsg(e)),
    });
  }
}
