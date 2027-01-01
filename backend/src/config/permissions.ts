export interface PermDef { key: string; label: string; requires?: string[] }
export interface PermGroup { key: string; label: string; permissions: PermDef[] }

const PRODUCT_FORM = ['product:read', 'brand:read', 'category:read'];

export const PERMISSION_GROUPS: PermGroup[] = [
  {
    key: 'products', label: 'Productos',
    permissions: [
      { key: 'product:read', label: 'Ver productos' },
      { key: 'product:create', label: 'Crear productos', requires: PRODUCT_FORM },
      { key: 'product:update', label: 'Editar y reactivar productos', requires: PRODUCT_FORM },
      { key: 'product:delete', label: 'Desactivar productos', requires: ['product:read'] },
    ],
  },
  {
    key: 'catalog', label: 'Catálogo',
    permissions: [
      { key: 'brand:read', label: 'Ver marcas' },
      { key: 'brand:manage', label: 'Gestionar marcas', requires: ['brand:read'] },
      { key: 'category:read', label: 'Ver categorías' },
      { key: 'category:manage', label: 'Gestionar categorías', requires: ['category:read'] },
    ],
  },
  {
    key: 'inventory', label: 'Inventario',
    permissions: [
      { key: 'stock:read', label: 'Ver stock y alertas' },
      { key: 'movement:read', label: 'Ver historial de movimientos' },
      { key: 'movement:in', label: 'Registrar entradas', requires: ['product:read'] },
      { key: 'movement:out', label: 'Registrar salidas', requires: ['product:read'] },
      { key: 'movement:adjust', label: 'Registrar ajustes', requires: ['product:read'] },
      { key: 'report:read', label: 'Exportar reportes', requires: ['movement:read'] },
    ],
  },
  {
    key: 'users', label: 'Usuarios',
    permissions: [
      { key: 'user:read', label: 'Ver usuarios' },
      { key: 'user:create', label: 'Crear usuarios', requires: ['user:read', 'role:read'] },
      { key: 'user:update', label: 'Editar usuarios', requires: ['user:read', 'role:read'] },
      { key: 'user:unlock', label: 'Desbloquear usuarios', requires: ['user:read'] },
      { key: 'user:reset-password', label: 'Restablecer contraseñas', requires: ['user:read'] },
    ],
  },
  {
    key: 'security', label: 'Seguridad',
    permissions: [
      { key: 'role:read', label: 'Ver roles y permisos' },
      { key: 'role:manage', label: 'Gestionar roles', requires: ['role:read'] },
      { key: 'audit:read', label: 'Ver auditoría' },
    ],
  },
];

export const PERMISSIONS: string[] = PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.key));
export const PERMISSION_SET = new Set(PERMISSIONS);

const REQUIRES = new Map(PERMISSION_GROUPS.flatMap((g) => g.permissions).map((p) => [p.key, p.requires ?? []]));

/** Permisos base que faltan para que el conjunto sea coherente. */
export function missingDependencies(perms: string[]): string[] {
  const have = new Set(perms);
  const missing = new Set<string>();
  for (const p of perms) for (const r of REQUIRES.get(p) ?? []) if (!have.has(r)) missing.add(r);
  return [...missing];
}

export const DEFAULT_ROLES: { name: string; description: string; permissions: string[] }[] = [
  { name: 'ADMIN', description: 'Acceso total al sistema', permissions: [...PERMISSIONS] },
  {
    name: 'ALMACEN',
    description: 'Gestiona catálogo, entradas, salidas y ajustes',
    permissions: [
      'brand:read', 'brand:manage', 'category:read', 'category:manage',
      'product:read', 'product:create', 'product:update',
      'movement:read', 'movement:in', 'movement:out', 'movement:adjust',
      'stock:read', 'report:read',
    ],
  },
  {
    name: 'TECNICO',
    description: 'Registra salidas y consulta stock',
    permissions: ['product:read', 'movement:read', 'movement:out', 'stock:read', 'brand:read', 'category:read'],
  },
  {
    name: 'CONSULTA',
    description: 'Solo lectura',
    permissions: ['product:read', 'movement:read', 'stock:read', 'report:read', 'brand:read', 'category:read'],
  },
];