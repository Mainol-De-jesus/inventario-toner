export type MovementType = 'IN' | 'OUT' | 'ADJUST';
export type StockStatus = 'OUT' | 'LOW' | 'OVER' | 'OK';

export interface Brand { _id: string; name: string; isActive: boolean; }
export interface Category { _id: string; name: string; kind: 'CONSUMIBLE' | 'EQUIPO' | 'ACCESORIO'; isActive: boolean; }

export interface Product {
  _id: string; sku: string; barcode?: string; name: string; modelo?: string;
  brand: { _id: string; name: string } | string;
  category: { _id: string; name: string; kind?: string } | string;
  compatiblePrinters: string[]; location?: string; unit: string;
  stock: number; minStock: number; maxStock: number; requiredQty: number;
  isActive: boolean; stockStatus: StockStatus; toBuy: number;
  description?: string;
}

export interface NewProduct {
  sku: string; barcode?: string; name: string; brand: string; category: string; modelo?: string;
  compatiblePrinters?: string[]; minStock?: number; maxStock?: number; requiredQty?: number;
  unit?: string; location?: string; description?: string;
}
export type UpdateProduct = Partial<Omit<NewProduct, 'barcode'>> & { barcode?: string | null; isActive?: boolean };

export type CatalogKind = 'brand' | 'category';
export type CategoryKind = 'CONSUMIBLE' | 'EQUIPO' | 'ACCESORIO';

export interface Page<T> { items: T[]; total: number; page: number; limit: number; }
export interface ProductQuery {
  search?: string; brand?: string; category?: string; status?: string;
  active?: string; sort?: string; page?: number; limit?: number;
}

export interface MovementPayload {
  type: MovementType; method: 'SCAN' | 'MANUAL'; reason: string;
  items: { product: string; quantity: number }[];
  requestId?: string; department?: string; printer?: string; receivedBy?: string;
  supplier?: string; reference?: string; notes?: string;
}

export interface MovementLine {
  _id: string; batchId: string; line: number; type: MovementType; method: 'SCAN' | 'MANUAL'; reason: string;
  quantity: number; delta: number; stockBefore: number; stockAfter: number;
  product: { _id: string; sku: string; barcode?: string; name: string; modelo?: string };
  user: { _id: string; name: string };
  department?: string; printer?: string; receivedBy?: string; supplier?: string; reference?: string; notes?: string;
  createdAt: string;
}

export interface StockAlert { sku: string; name: string; stock: number; minStock: number; toBuy: number; status: 'LOW' | 'OUT'; }
export interface MovementResult { batchId: string; duplicated?: boolean; movements: MovementLine[]; alerts: StockAlert[]; }

export interface MovementQuery {
  type?: string; method?: string; search?: string; department?: string; batch?: string;
  user?: string; from?: string; to?: string; page?: number; limit?: number;
}