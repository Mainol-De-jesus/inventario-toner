import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

export interface CriticalItem {
  id: string; sku: string; name: string; brand?: string;
  stock: number; minStock: number; toBuy: number; status: 'OUT' | 'LOW';
}
export interface RecentMovement {
  id: string; type: 'IN' | 'OUT' | 'ADJUST'; delta: number; product?: string; sku?: string;
  user?: string; department?: string; reason: string; createdAt: string;
}
export interface SecurityEvent { id: string; action: string; email?: string; ip?: string; createdAt: string; }

export interface DashboardData {
  generatedAt: string;
  scope: { stock: boolean; movements: boolean; users: boolean; security: boolean };
  stock?: {
    products: number; units: number; out: number; low: number; over: number; toBuy: number;
    byCategory: { name: string; units: number; products: number }[];
    critical: CriticalItem[];
  };
  movements?: {
    today: { in: number; out: number; ops: number };
    series: { date: string; in: number; out: number }[];
    topProducts: { name: string; sku: string; units: number }[];
    byDepartment: { name: string; units: number }[];
    methods: { scan: number; manual: number };
    recent: RecentMovement[];
  };
  users?: { total: number; active: number; locked: number; lockedList: { id: string; name: string; email: string }[] };
  security?: { failedLogins24h: number; denied24h: number; recent: SecurityEvent[] };
  mine?: { today: { ops: number; units: number }; week: { ops: number; units: number } };
}

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private http = inject(HttpClient);
  get() { return this.http.get<DashboardData>('/api/dashboard'); }
}