import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { errMsg } from '../../core/http-utils';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon';
import { AuthShell } from './auth-shell';

const STYLES = `
  .title { font-size: 28px; } .sub { margin: 4px 0 24px; }
  .back { display: inline-flex; margin-top: 18px; color: var(--primary); font-weight: 600; }
  .meter { display: flex; gap: 4px; margin-top: 8px; }
  .meter i { flex: 1; height: 5px; border-radius: 9px; background: var(--border); transition: background .25s; }
  .meter i.on1 { background: var(--danger); } .meter i.on2 { background: var(--warn); }
  .meter i.on3 { background: var(--info); } .meter i.on4 { background: var(--success); }
`;

@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, IconComponent, AuthShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-shell>
      <h2 class="title">Recuperar contraseña</h2>
      <p class="muted sub">Te enviaremos un enlace temporal (válido por 15 minutos).</p>

      @if (message()) {
        <div class="alert success" role="status">{{ message() }}</div>
      } @else {
        @if (error()) { <div class="alert danger">{{ error() }}</div> }
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="field">
            <label for="email">Correo electrónico</label>
            <div class="input-wrap"><app-icon name="mail" />
              <input id="email" type="email" formControlName="email" placeholder="usuario@empresa.com" /></div>
            @if (form.controls.email.invalid && form.controls.email.touched) { <small class="err">Ingresa un correo válido</small> }
          </div>
          <button class="btn btn-primary btn-block" [disabled]="loading()">
            @if (loading()) { <span class="spinner"></span> Enviando… } @else { Enviar enlace }
          </button>
        </form>
      }
      <a class="back" routerLink="/login">← Volver al inicio de sesión</a>
    </app-auth-shell>`,
  styles: [STYLES],
})
export class ForgotPassword {
  private auth = inject(AuthService);
  loading = signal(false);
  error = signal<string | null>(null);
  message = signal<string | null>(null);

  form = inject(FormBuilder).nonNullable.group({ email: ['', [Validators.required, Validators.email]] });

  submit() {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.loading.set(true);
    this.auth.forgot(this.form.getRawValue().email.trim().toLowerCase()).subscribe({
      next: (r) => { this.message.set(r.message); this.loading.set(false); },
      error: (e) => { this.error.set(errMsg(e)); this.loading.set(false); },
    });
  }
}

const sameAs = (g: AbstractControl): ValidationErrors | null =>
  g.get('newPassword')?.value === g.get('confirm')?.value ? null : { mismatch: true };

@Component({
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, RouterLink, IconComponent, AuthShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-shell>
      <h2 class="title">Nueva contraseña</h2>
      @if (!token()) {
        <div class="alert danger">El enlace no es válido. Solicita uno nuevo.</div>
        <a class="back" routerLink="/forgot-password">Solicitar nuevo enlace</a>
      } @else {
        <p class="muted sub">Mínimo 8 caracteres, con mayúscula, minúscula y número.</p>
        @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="field">
            <label for="np">Nueva contraseña</label>
            <div class="input-wrap"><app-icon name="lock" />
              <input id="np" [type]="show() ? 'text' : 'password'" formControlName="newPassword" autocomplete="new-password" />
              <button type="button" (click)="show.set(!show())" aria-label="Mostrar u ocultar"><app-icon [name]="show() ? 'eyeOff' : 'eye'" /></button>
            </div>
            <div class="meter" aria-hidden="true">
              @for (n of [1, 2, 3, 4]; track n) { <i [class]="strength() >= n ? 'on' + strength() : ''"></i> }
            </div>
            @if (form.controls.newPassword.invalid && form.controls.newPassword.touched) {
              <small class="err">No cumple los requisitos de seguridad</small>
            }
          </div>
          <div class="field">
            <label for="cf">Confirmar contraseña</label>
            <div class="input-wrap"><app-icon name="lock" />
              <input id="cf" [type]="show() ? 'text' : 'password'" formControlName="confirm" autocomplete="new-password" /></div>
            @if (form.hasError('mismatch') && form.controls.confirm.touched) { <small class="err">Las contraseñas no coinciden</small> }
          </div>
          <button class="btn btn-primary btn-block" [disabled]="loading()">
            @if (loading()) { <span class="spinner"></span> Guardando… } @else { Restablecer contraseña }
          </button>
        </form>
      }
    </app-auth-shell>`,
  styles: [STYLES],
})
export class ResetPassword {
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);

  token = input<string>(); // ?token=...
  show = signal(false);
  loading = signal(false);
  error = signal<string | null>(null);

  form = inject(FormBuilder).nonNullable.group(
    {
      newPassword: ['', [Validators.required, Validators.pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,72}$/)]],
      confirm: ['', Validators.required],
    },
    { validators: sameAs }
  );

  private pw = toSignal(this.form.controls.newPassword.valueChanges, { initialValue: '' });
  strength = computed(() => {
    const v = this.pw();
    let s = 0;
    if (v.length >= 8) s++;
    if (/[a-z]/.test(v) && /[A-Z]/.test(v)) s++;
    if (/\d/.test(v)) s++;
    if (/[^A-Za-z0-9]/.test(v)) s++;
    return s;
  });

  submit() {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.loading.set(true);
    this.auth.reset(this.token()!, this.form.getRawValue().newPassword).subscribe({
      next: (r) => {
        this.toast.success(r.message);
        this.router.navigate(['/login']);
      },
      error: (e) => { this.error.set(errMsg(e)); this.loading.set(false); },
    });
  }
}