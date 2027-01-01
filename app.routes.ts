import { Routes } from '@angular/router';
import { authGuard, guestGuard, permissionGuard } from './core/guards';

export const routes: Routes = [
  { path: 'login', canActivate: [guestGuard], title: 'Iniciar sesión', loadComponent: () => import('./features/auth/login').then((m) => m.Login) },
  { path: 'forgot-password', canActivate: [guestGuard], title: 'Recuperar contraseña', loadComponent: () => import('./features/auth/recovery').then((m) => m.ForgotPassword) },
  { path: 'reset-password', canActivate: [guestGuard], title: 'Nueva contraseña', loadComponent: () => import('./features/auth/recovery').then((m) => m.ResetPassword) },
  {
    path: '',
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'Dashboard', loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard) },

      { path: 'scan', canActivate: [permissionGuard('movement:in', 'movement:out', 'movement:adjust')], title: 'Escáner', loadComponent: () => import('./features/scan/scan').then((m) => m.Scan) },
      { path: 'products', canActivate: [permissionGuard('product:read')], title: 'Productos', loadComponent: () => import('./features/products/products').then((m) => m.Products) },
      { path: 'movements', canActivate: [permissionGuard('movement:read')], title: 'Movimientos', loadComponent: () => import('./features/movements/movements').then((m) => m.Movements) },
      { path: 'catalog', canActivate: [permissionGuard('brand:read', 'category:read')], title: 'Catálogo', loadComponent: () => import('./features/catalog/catalog').then((m) => m.Catalog) },
      { path: 'users', canActivate: [permissionGuard('user:read')], title: 'Usuarios', loadComponent: () => import('./features/users/users').then((m) => m.Users) },
      { path: 'roles', canActivate: [permissionGuard('role:read')], title: 'Roles y permisos', loadComponent: () => import('./features/roles/roles').then((m) => m.Roles) },
      { path: 'profile', title: 'Mi perfil', loadComponent: () => import('./features/profile/profile').then((m) => m.Profile) },
      { path: 'audit', canActivate: [permissionGuard('audit:read')], title: 'Auditoría', loadComponent: () => import('./features/audit/audit').then((m) => m.Audit) },
      { path: 'forbidden', title: 'Sin permiso', loadComponent: () => import('./shared/placeholder').then((m) => m.Forbidden) },
    ],
  },
  { path: '**', redirectTo: '' },
];