import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { errMsg } from '../../core/http-utils';
import { PASSWORD_RE, copyText, genPassword } from '../../core/password';
import { ToastService } from '../../core/toast.service';
import { RoleRef, UserRow, UsersApi } from '../../core/users.api';
import { IconComponent } from '../../shared/icon';
import { Modal } from '../../shared/modal';

const STYLES = `
  .tools { display: flex; gap: 14px; margin-top: 2px; }
  .link { color: var(--primary); font-weight: 600; font-size: 13px; background: none; border: 0; cursor: pointer; font-family: inherit; padding: 0; }
  .foot { display: flex; justify-content: flex-end; gap: 10px; margin-top: 8px; }
  .sw-row { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
  .sw { position: relative; width: 42px; height: 24px; border-radius: 99px; background: var(--border); border: 0; cursor: pointer; transition: .2s; flex: none; }
  .sw::after { content: ''; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: .2s; }
  .sw[aria-checked='true'] { background: var(--success); } .sw[aria-checked='true']::after { transform: translateX(18px); }
  .sw[disabled] { opacity: .45; cursor: not-allowed; }
`;

@Component({
  selector: 'app-user-form',
  imports: [ReactiveFormsModule, IconComponent, Modal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [title]="user() ? 'Editar usuario' : 'Nuevo usuario'" [width]="540" (closed)="closed.emit()">
      @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="field">
          <label for="uf-name">Nombre completo *</label>
          <div class="input-wrap"><app-icon name="user" [size]="18" /><input id="uf-name" formControlName="name" maxlength="80" autocomplete="off" /></div>
          @if (bad('name')) { <small class="err">Obligatorio (2 a 80 caracteres)</small> }
        </div>
        <div class="field">
          <label for="uf-email">Correo electrónico *</label>
          <div class="input-wrap"><app-icon name="mail" [size]="18" /><input id="uf-email" type="email" formControlName="email" maxlength="120" autocomplete="off" /></div>
          @if (bad('email')) { <small class="err">Ingresa un correo válido</small> }
        </div>
        <div class="field">
          <label for="uf-role">Rol *</label>
          <div class="input-wrap">
            <select id="uf-role" formControlName="role">
              <option value="" disabled>Selecciona…</option>
              @for (r of roleOpts(); track r._id) { <option [value]="r._id">{{ r.name }}</option> }
            </select>
          </div>
          @if (bad('role')) { <small class="err">Selecciona un rol</small> }
          @if (locked()) { <small class="muted">El rol y el estado de esta cuenta no se pueden cambiar desde aquí.</small> }
        </div>
        @if (!user()) {
          <div class="field">
            <label for="uf-pw">Contraseña temporal *</label>
            <div class="input-wrap">
              <app-icon name="lock" [size]="18" />
              <input id="uf-pw" [type]="show() ? 'text' : 'password'" formControlName="password" autocomplete="new-password" />
              <button type="button" (click)="show.set(!show())" aria-label="Mostrar u ocultar"><app-icon [name]="show() ? 'eyeOff' : 'eye'" /></button>
            </div>
            <div class="tools">
              <button class="link" type="button" (click)="generate()">Generar segura</button>
              <button class="link" type="button" (click)="copy()">Copiar</button>
            </div>
            @if (bad('password')) { <small class="err">Mínimo 8 caracteres, con mayúscula, minúscula y número</small> }
            <small class="muted">Entrégala por un canal seguro. Deberá cambiarla en su primer inicio de sesión.</small>
          </div>
        } @else {
          <div class="sw-row">
            <button type="button" class="sw" role="switch" [attr.aria-checked]="form.controls.isActive.value"
              [disabled]="form.controls.isActive.disabled" (click)="form.controls.isActive.setValue(!form.controls.isActive.value)" aria-label="Cuenta activa"></button>
            <div><strong>Cuenta {{ form.controls.isActive.value ? 'activa' : 'desactivada' }}</strong>
              <small class="muted" style="display:block">Al desactivarla se cierra su sesión de inmediato.</small></div>
          </div>
        }
        <div class="foot">
          <button class="btn btn-ghost" type="button" (click)="closed.emit()">Cancelar</button>
          <button class="btn btn-primary" type="submit" [disabled]="saving()">
            @if (saving()) { <span class="spinner"></span> Guardando… } @else { {{ user() ? 'Guardar cambios' : 'Crear usuario' }} }
          </button>
        </div>
      </form>
    </app-modal>`,
  styles: [STYLES],
})
export class UserForm implements OnInit {
  user = input<UserRow | null>(null);
  roles = input.required<RoleRef[]>();
  selfId = input<string | null>(null);
  saved = output<void>();
  closed = output<void>();

  private api = inject(UsersApi);
  private toast = inject(ToastService);
  show = signal(false);
  saving = signal(false);
  error = signal<string | null>(null);

  locked = computed(() => {
    const u = this.user();
    return !!u && (u.isSuperAdmin || u._id === this.selfId());
  });
  roleOpts = computed(() => {
    const cur = this.user()?.role;
    return cur && !this.roles().some((r) => r._id === cur._id) ? [cur, ...this.roles()] : this.roles();
  });

  form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    email: [''],
    role: ['', Validators.required],
    password: [''],
    isActive: [true],
  });

  ngOnInit() {
    const u = this.user();
    const c = this.form.controls;
    if (u) {
      this.form.patchValue({ name: u.name, email: u.email, role: u.role._id, isActive: u.isActive });
      c.email.disable();
      c.password.disable();
      if (this.locked()) { c.role.disable(); c.isActive.disable(); }
    } else {
      c.email.setValidators([Validators.required, Validators.email, Validators.maxLength(120)]);
      c.password.setValidators([Validators.required, Validators.pattern(PASSWORD_RE)]);
      c.email.updateValueAndValidity();
      c.password.updateValueAndValidity();
    }
  }

  bad(name: 'name' | 'email' | 'role' | 'password') {
    const c = this.form.controls[name];
    return c.enabled && c.invalid && (c.touched || c.dirty);
  }

  generate() { this.form.controls.password.setValue(genPassword()); this.show.set(true); }
  async copy() {
    const value = this.form.controls.password.value;
    if (value) this.toast.info((await copyText(value)) ? 'Contraseña copiada' : 'No se pudo copiar');
  }

  submit() {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.saving.set(true);
    this.error.set(null);
    const value = this.form.getRawValue();
    const user = this.user();
    if (!user) {
      this.api.create({
        name: value.name.trim(), email: value.email.trim().toLowerCase(), password: value.password, role: value.role,
      }).subscribe({
        next: () => { this.toast.success('Usuario creado'); this.saved.emit(); },
        error: (e) => { this.error.set(errMsg(e)); this.saving.set(false); },
      });
      return;
    }

    const diff: { name?: string; role?: string; isActive?: boolean } = {};
    if (value.name.trim() !== user.name) diff.name = value.name.trim();
    if (!this.locked()) {
      if (value.role !== user.role._id) diff.role = value.role;
      if (value.isActive !== user.isActive) diff.isActive = value.isActive;
    }
    if (!Object.keys(diff).length) { this.toast.info('No hay cambios que guardar'); this.closed.emit(); return; }
    this.api.update(user._id, diff).subscribe({
      next: () => { this.toast.success('Usuario actualizado'); this.saved.emit(); },
      error: (e) => { this.error.set(errMsg(e)); this.saving.set(false); },
    });
  }
}

@Component({
  selector: 'app-reset-dialog',
  imports: [ReactiveFormsModule, IconComponent, Modal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal title="Restablecer contraseña" [width]="480" (closed)="closed.emit()">
      <p class="muted" style="margin-top:-6px">Nueva contraseña temporal para <strong>{{ user().name }}</strong>. Se cerrará su sesión y deberá cambiarla al ingresar.</p>
      @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="field">
          <label for="rd-pw">Contraseña temporal *</label>
          <div class="input-wrap">
            <app-icon name="lock" [size]="18" />
            <input id="rd-pw" [type]="show() ? 'text' : 'password'" formControlName="password" autocomplete="new-password" />
            <button type="button" (click)="show.set(!show())" aria-label="Mostrar u ocultar"><app-icon [name]="show() ? 'eyeOff' : 'eye'" /></button>
          </div>
          <div class="tools">
            <button class="link" type="button" (click)="generate()">Generar segura</button>
            <button class="link" type="button" (click)="copy()">Copiar</button>
          </div>
          @if (form.controls.password.invalid && form.controls.password.touched) { <small class="err">Mínimo 8 caracteres, con mayúscula, minúscula y número</small> }
        </div>
        <div class="foot">
          <button class="btn btn-ghost" type="button" (click)="closed.emit()">Cancelar</button>
          <button class="btn btn-primary" type="submit" [disabled]="saving()">
            @if (saving()) { <span class="spinner"></span> Guardando… } @else { Restablecer }
          </button>
        </div>
      </form>
    </app-modal>`,
  styles: [STYLES],
})
export class ResetDialog {
  user = input.required<UserRow>();
  done = output<void>();
  closed = output<void>();
  private api = inject(UsersApi);
  private toast = inject(ToastService);

  show = signal(false);
  saving = signal(false);
  error = signal<string | null>(null);
  form = inject(FormBuilder).nonNullable.group({ password: ['', [Validators.required, Validators.pattern(PASSWORD_RE)]] });

  generate() { this.form.controls.password.setValue(genPassword()); this.show.set(true); }
  async copy() {
    const value = this.form.controls.password.value;
    if (value) this.toast.info((await copyText(value)) ? 'Contraseña copiada' : 'No se pudo copiar');
  }
  submit() {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.saving.set(true);
    this.api.resetPassword(this.user()._id, this.form.getRawValue().password).subscribe({
      next: (r) => { this.toast.success(r.message); this.done.emit(); },
      error: (e) => { this.error.set(errMsg(e)); this.saving.set(false); },
    });
  }
}
