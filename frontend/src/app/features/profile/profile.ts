import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { errMsg } from '../../core/http-utils';
import { PASSWORD_RE, strength } from '../../core/password';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon';

const sameAs = (group: AbstractControl): ValidationErrors | null =>
  group.get('newPassword')?.value === group.get('confirm')?.value ? null : { mismatch: true };

@Component({
  selector: 'app-profile',
  imports: [ReactiveFormsModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header><h1>Mi perfil</h1><p class="muted">Tu cuenta y la seguridad de tu acceso.</p></header>
      @if (forced()) {
        <div class="alert danger" role="alert"><strong>Debes cambiar tu contraseña temporal</strong> antes de usar el sistema.</div>
      }
      <div class="grid">
        <article class="card me">
          <span class="avatar">{{ initials() }}</span>
          <h2>{{ auth.user()?.name }}</h2>
          <p class="muted">{{ auth.user()?.email }}</p>
          <span class="badge info">{{ auth.roleLabel() }}</span>
          <p class="muted small">{{ auth.user()?.permissions?.length ?? 0 }} permisos asignados a tu rol.</p>
        </article>
        <article class="card">
          <h3>Cambiar contraseña</h3>
          <p class="muted sub">Al cambiarla se cerrará tu sesión y deberás ingresar con la nueva.</p>
          @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="field">
              <label for="pf-cur">Contraseña actual</label>
              <div class="input-wrap"><app-icon name="lock" [size]="18" /><input id="pf-cur" [type]="show() ? 'text' : 'password'" formControlName="currentPassword" autocomplete="current-password" /></div>
              @if (bad('currentPassword')) { <small class="err">Ingresa tu contraseña actual</small> }
            </div>
            <div class="field">
              <label for="pf-new">Nueva contraseña</label>
              <div class="input-wrap">
                <app-icon name="lock" [size]="18" /><input id="pf-new" [type]="show() ? 'text' : 'password'" formControlName="newPassword" autocomplete="new-password" />
                <button type="button" (click)="show.set(!show())" aria-label="Mostrar u ocultar"><app-icon [name]="show() ? 'eyeOff' : 'eye'" /></button>
              </div>
              <div class="meter" aria-hidden="true">@for (n of [1, 2, 3, 4]; track n) { <i [class]="level() >= n ? 'on' + level() : ''"></i> }</div>
              @if (bad('newPassword')) { <small class="err">Mínimo 8 caracteres, con mayúscula, minúscula y número</small> }
            </div>
            <div class="field">
              <label for="pf-cf">Confirmar nueva contraseña</label>
              <div class="input-wrap"><app-icon name="lock" [size]="18" /><input id="pf-cf" [type]="show() ? 'text' : 'password'" formControlName="confirm" autocomplete="new-password" /></div>
              @if (form.hasError('mismatch') && form.controls.confirm.touched) { <small class="err">Las contraseñas no coinciden</small> }
            </div>
            <button class="btn btn-primary" type="submit" [disabled]="saving()">
              @if (saving()) { <span class="spinner"></span> Guardando… } @else { Cambiar contraseña }
            </button>
          </form>
        </article>
      </div>
    </section>`,
  styles: [`
    .page { display: grid; gap: 16px; max-width: 920px; animation: fadeUp .35s ease; }
    h1 { font-size: 24px; } header p { margin: 4px 0 0; }
    .grid { display: grid; grid-template-columns: 280px 1fr; gap: 16px; align-items: start; }
    @media (max-width: 800px) { .grid { grid-template-columns: 1fr; } }
    .me { display: grid; justify-items: center; gap: 6px; text-align: center; }
    .me h2 { font-size: 18px; } .me p { margin: 0; } .small { font-size: 12px; margin-top: 8px !important; }
    .avatar { width: 72px; height: 72px; border-radius: 50%; background: var(--grad); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 24px; margin-bottom: 6px; }
    h3 { font-size: 16px; } .sub { margin: 4px 0 18px; }
    .meter { display: flex; gap: 4px; margin-top: 8px; }
    .meter i { flex: 1; height: 5px; border-radius: 9px; background: var(--border); transition: background .25s; }
    .meter i.on1 { background: var(--danger); } .meter i.on2 { background: var(--warn); } .meter i.on3 { background: var(--info); } .meter i.on4 { background: var(--success); }
  `],
})
export class Profile {
  auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);
  show = signal(false);
  saving = signal(false);
  error = signal<string | null>(null);
  forced = computed(() => !!this.auth.user()?.mustChangePassword);
  initials = computed(() => (this.auth.user()?.name ?? '?').split(' ').slice(0, 2).map((part) => part[0] ?? '').join('').toUpperCase());

  form = inject(FormBuilder).nonNullable.group(
    {
      currentPassword: ['', Validators.required],
      newPassword: ['', [Validators.required, Validators.pattern(PASSWORD_RE)]],
      confirm: ['', Validators.required],
    },
    { validators: sameAs }
  );
  private password = toSignal(this.form.controls.newPassword.valueChanges, { initialValue: '' });
  level = computed(() => strength(this.password()));

  bad(name: 'currentPassword' | 'newPassword') {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || control.dirty);
  }
  submit() {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.saving.set(true);
    this.error.set(null);
    const { currentPassword, newPassword } = this.form.getRawValue();
    this.auth.changePassword(currentPassword, newPassword).subscribe({
      next: (result) => {
        this.toast.success(result.message);
        this.auth.clearSession();
        this.router.navigate(['/login']);
      },
      error: (e) => { this.error.set(errMsg(e)); this.saving.set(false); },
    });
  }
}
