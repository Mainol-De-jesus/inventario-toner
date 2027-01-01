import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';

const PUBLIC_AUTH = /\/auth\/(login|refresh|forgot-password|reset-password)$/;

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const isPublic = PUBLIC_AUTH.test(req.url);

  const withToken = (r: typeof req) => {
    const t = auth.token();
    return t && r.url.startsWith('/api') && !isPublic ? r.clone({ setHeaders: { Authorization: `Bearer ${t}` } }) : r;
  };

  return next(withToken(req)).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 403 && err.error?.code === 'PASSWORD_CHANGE_REQUIRED') {
        auth.forcePasswordChange();
        return throwError(() => err);
      }
      if (err.status !== 401 || isPublic) return throwError(() => err);

      // Token vencido: renueva una vez y reintenta la petición original
      return auth.refresh().pipe(
        switchMap(() => next(withToken(req))),
        catchError(() => {
          auth.expire();
          return throwError(() => err);
        })
      );
    })
  );
};