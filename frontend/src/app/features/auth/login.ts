import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { errMsg } from '../../core/http-utils';
import { IconComponent } from '../../shared/icon';
import { AuthShell } from './auth-shell';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, IconComponent, AuthShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-shell>
      <h2 class="title">Bienvenido</h2>
      <p class="muted sub">Ingresa con tu cuenta para continuar</p>

      @if (error()) { <div class="alert danger" role="alert">{{ error() }}</div> }

      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="field">
          <label for="email">Correo electrónico</label>
          <div class="input-wrap">
            <app-icon name="mail" />
            <input id="email" type="email" formControlName="email" autocomplete="username" placeholder="usuario@empresa.com" />
          </div>
          @if (invalid('email')) { <small class="err">Ingresa un correo válido</small> }
        </div>

        <div class="field">
          <label for="password">Contraseña</label>
          <div class="input-wrap">
            <app-icon name="lock" />
            <input id="password" [type]="show() ? 'text' : 'password'" formControlName="password" autocomplete="current-password" placeholder="••••••••" />
            <button type="button" (click)="show.set(!show())" [attr.aria-label]="show() ? 'Ocultar contraseña' : 'Mostrar contraseña'">
              <app-icon [name]="show() ? 'eyeOff' : 'eye'" />
            </button>
          </div>
          @if (invalid('password')) { <small class="err">Ingresa tu contraseña</small> }
        </div>

        <a class="forgot" routerLink="/forgot-password">¿Olvidaste tu contraseña?</a>

        <button class="btn btn-primary btn-block" [disabled]="loading()">
          @if (loading()) { <span class="spinner"></span> Ingresando… } @else { Iniciar sesión }
        </button>
      </form>
    </app-auth-shell>`,
  styles: [`
    .title { font-size: 28px; } .sub { margin: 4px 0 24px; }
    .forgot { display: block; text-align: right; margin: -4px 0 18px; color: var(--primary); font-weight: 600; font-size: 13px; }
  `],
})
export class Login {
  private auth = inject(AuthService);
  private router = inject(Router);

  returnUrl = input<string>(); // viene del query param ?returnUrl=
  show = signal(false);
  loading = signal(false);
  error = signal<string | null>(null);

  form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  invalid(c: 'email' | 'password') {
    const ctrl = this.form.controls[c];
    return ctrl.invalid && (ctrl.touched || ctrl.dirty);
  }

  submit() {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.loading.set(true);
    this.error.set(null);

    const { email, password } = this.form.getRawValue();
    this.auth.login(email.trim().toLowerCase(), password).subscribe({
      next: () => {
        const r = this.returnUrl();
        // Solo rutas internas (evita redirecciones abiertas)
        this.router.navigateByUrl(r && r.startsWith('/') && !r.startsWith('//') ? r : '/dashboard');
      },
      error: (e) => {
        this.error.set(errMsg(e));
        this.loading.set(false);
      },
    });
  }
}