import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { toParams } from './http-utils';
import { Page } from './inventory.models';

export interface AuditEntry {
  _id: string; user?: string | null; email?: string; action: string; entity?: string; entityId?: string;
  method?: string; path?: string; status?: number; ip?: string; userAgent?: string; meta?: unknown; createdAt: string;
}
export interface AuditQuery {
  search?: string; action?: string; group?: string; user?: string; from?: string; to?: string; page?: number; limit?: number;
}

@Injectable({ providedIn: 'root' })
export class AuditApi {
  private http = inject(HttpClient);
  list(q: AuditQuery) { return this.http.get<Page<AuditEntry>>('/api/audit', { params: toParams(q) }); }
  actions() { return this.http.get<string[]>('/api/audit/actions'); }
  export(q: AuditQuery) { return this.http.get('/api/audit/export', { params: toParams(q), responseType: 'blob' }); }
}