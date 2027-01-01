import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, firstValueFrom, map, of, shareReplay, tap } from 'rxjs';
import { AuthResponse, ROLE_LABELS, SessionUser } from './models';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  readonly user = signal<SessionUser | null>(null);
  readonly token = signal<string | null>(null); // solo en memoria (nunca en localStorage)
  readonly isLoggedIn = computed(() => !!this.user());
  readonly roleLabel = computed(() => {
    const r = this.user()?.role ?? '';
    return ROLE_LABELS[r] ?? r;
  });

  private inflight?: Observable<AuthResponse>;

  /** Al abrir la app intenta recuperar la sesión con la cookie del refresh token. */
  init(): Promise<void> {
    return firstValueFrom(
      this.refresh().pipe(map(() => undefined), catchError(() => of(undefined)))
    );
  }

  login(email: string, password: string) {
    return this.http
      .post<AuthResponse>('/api/auth/login', { email, password })
      .pipe(tap((r) => this.setSession(r)));
  }

  /** Una sola renovación a la vez, aunque fallen varias peticiones juntas. */
  refresh(): Observable<AuthResponse> {
    if (!this.inflight) {
      this.inflight = this.http.post<AuthResponse>('/api/auth/refresh', {}).pipe(
        tap((r) => this.setSession(r)),
        finalize(() => (this.inflight = undefined)),
        shareReplay(1)
      );
    }
    return this.inflight;
  }

  logout() {
    this.http
      .post('/api/auth/logout', {})
      .pipe(catchError(() => of(null)))
      .subscribe(() => {
        this.clearSession();
        this.router.navigate(['/login']);
      });
  }

  /** Sesión vencida: limpia y manda al login recordando la ruta. */
  expire() {
    const returnUrl = this.router.url;
    this.clearSession();
    this.router.navigate(['/login'], { queryParams: returnUrl && returnUrl !== '/login' ? { returnUrl } : {} });
  }

  clearSession() {
    this.token.set(null);
    this.user.set(null);
  }

  has(permission: string) {
    return !!this.user()?.permissions.includes(permission);
  }
  /** true si no se pide ninguno, o si el usuario tiene al menos uno. */
  hasAny(...permissions: string[]) {
    return permissions.length === 0 || permissions.some((p) => this.has(p));
  }

  forgot(email: string) {
    return this.http.post<{ message: string }>('/api/auth/forgot-password', { email });
  }
  reset(token: string, newPassword: string) {
    return this.http.post<{ message: string }>('/api/auth/reset-password', { token, newPassword });
  }

  changePassword(currentPassword: string, newPassword: string) {
    return this.http.post<{ message: string }>('/api/auth/change-password', { currentPassword, newPassword });
  }

  /** El backend exige cambiar la contraseña temporal antes de continuar. */
  forcePasswordChange() {
    const u = this.user();
    if (u && !u.mustChangePassword) this.user.set({ ...u, mustChangePassword: true });
    this.router.navigate(['/profile']);
  }

  private setSession(r: AuthResponse) {
    this.token.set(r.accessToken);
    this.user.set(r.user);
  }
}