import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isLoggedIn()) return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
  if (auth.user()?.mustChangePassword && !state.url.startsWith('/profile')) return router.createUrlTree(['/profile']);
  return true;
};

export const guestGuard: CanActivateFn = () =>
  inject(AuthService).isLoggedIn() ? inject(Router).createUrlTree(['/dashboard']) : true;

/** Permite el acceso si el usuario tiene al menos uno de los permisos indicados. */
export const permissionGuard =
  (...permissions: string[]): CanActivateFn =>
  () =>
    inject(AuthService).hasAny(...permissions) ? true : inject(Router).createUrlTree(['/forbidden']);