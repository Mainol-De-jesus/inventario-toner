import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import { toParams } from './http-utils';
import {
  Brand, CatalogKind, Category, MovementLine, MovementPayload, MovementQuery, MovementResult, NewProduct, Page, Product, ProductQuery, UpdateProduct,
} from './inventory.models';

@Injectable({ providedIn: 'root' })
export class ProductsApi {
  private http = inject(HttpClient);

  list(q: ProductQuery) {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
    return this.http.get<Page<Product>>('/api/products', { params });
  }
  byBarcode(code: string) {
    return this.http.get<Product>(`/api/products/barcode/${encodeURIComponent(code)}`);
  }
  search(q: string, limit = 8) {
    return this.http.get<Page<Product>>('/api/products', { params: { search: q, limit } }).pipe(map((r) => r.items));
  }
  create(body: NewProduct) {
    return this.http.post<Product>('/api/products', body);
  }
  update(id: string, body: UpdateProduct) {
    return this.http.patch<Product>(`/api/products/${id}`, body);
  }
  deactivate(id: string) {
    return this.http.delete<{ message: string }>(`/api/products/${id}`);
  }
}

const PATHS: Record<CatalogKind, string> = { brand: '/api/brands', category: '/api/categories' };

@Injectable({ providedIn: 'root' })
export class CatalogApi {
  private http = inject(HttpClient);

  brands(all = false) { return this.list<Brand>('brand', all); }
  categories(all = false) { return this.list<Category>('category', all); }

  list<T = Brand | Category>(kind: CatalogKind, all = false) {
    return this.http.get<T[]>(PATHS[kind], { params: all ? { all: 'true' } : {} });
  }
  create(kind: CatalogKind, body: Record<string, unknown>) {
    return this.http.post<Brand | Category>(PATHS[kind], body);
  }
  update(kind: CatalogKind, id: string, body: Record<string, unknown>) {
    return this.http.patch<Brand | Category>(`${PATHS[kind]}/${id}`, body);
  }
  remove(kind: CatalogKind, id: string) {
    return this.http.delete<{ message: string }>(`${PATHS[kind]}/${id}`);
  }
}

@Injectable({ providedIn: 'root' })
export class MovementsApi {
  private http = inject(HttpClient);
  create(payload: MovementPayload) { return this.http.post<MovementResult>('/api/movements', payload); }
  list(q: MovementQuery) { return this.http.get<Page<MovementLine>>('/api/movements', { params: toParams(q) }); }
  export(q: MovementQuery) { return this.http.get('/api/movements/export', { params: toParams(q), responseType: 'blob' }); }
}