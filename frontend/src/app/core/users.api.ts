import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import { toParams } from './http-utils';
import { Page } from './inventory.models';

export interface UserLite { _id: string; name: string; email: string; }
export interface RoleRef { _id: string; name: string; }
export interface UserRow {
  _id: string; name: string; email: string; role: RoleRef; isActive: boolean; isLocked: boolean; isSuperAdmin: boolean;
  failedAttempts: number; lockUntil?: string | null; lastLogin?: string; createdAt: string;
}
export interface UserQuery { search?: string; role?: string; status?: string; page?: number; limit?: number; }

export interface PermDef { key: string; label: string; requires?: string[]; }
export interface PermGroup { key: string; label: string; permissions: PermDef[]; }
export interface RoleRow { _id: string; name: string; description?: string; permissions: string[]; isSystem: boolean; userCount: number; }

@Injectable({ providedIn: 'root' })
export class UsersApi {
  private http = inject(HttpClient);

  /** Lista corta para filtros (usada en Movimientos). */
  list() {
    return this.http.get<{ items: UserLite[] }>('/api/users', { params: { limit: 100 } }).pipe(map((r) => r.items));
  }
  page(q: UserQuery) { return this.http.get<Page<UserRow>>('/api/users', { params: toParams(q) }); }
  create(body: { name: string; email: string; password: string; role: string }) {
    return this.http.post<UserRow>('/api/users', body);
  }
  update(id: string, body: { name?: string; role?: string; isActive?: boolean }) {
    return this.http.patch<UserRow>(`/api/users/${id}`, body);
  }
  unlock(id: string) { return this.http.post<{ message: string }>(`/api/users/${id}/unlock`, {}); }
  resetPassword(id: string, newPassword: string) {
    return this.http.post<{ message: string }>(`/api/users/${id}/reset-password`, { newPassword });
  }
}

@Injectable({ providedIn: 'root' })
export class RolesApi {
  private http = inject(HttpClient);
  list() { return this.http.get<RoleRow[]>('/api/roles'); }
  catalog() { return this.http.get<PermGroup[]>('/api/roles/permissions'); }
  create(body: { name: string; description?: string; permissions: string[] }) { return this.http.post<RoleRow>('/api/roles', body); }
  update(id: string, body: { description?: string; permissions?: string[] }) { return this.http.patch<RoleRow>(`/api/roles/${id}`, body); }
  remove(id: string) { return this.http.delete<{ message: string }>(`/api/roles/${id}`); }
}
