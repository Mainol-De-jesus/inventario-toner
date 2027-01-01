import { Request, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { Product } from '../models/Product';
import { Brand } from '../models/Brand';
import { Category } from '../models/Category';
import { asString, escapeRegex, pagination } from '../utils/query';

const POPULATE = [
  { path: 'brand', select: 'name' },
  { path: 'category', select: 'name kind' },
];

const STATUS_FILTERS = new Map<string, Record<string, unknown>>([
  ['OUT', { stock: 0 }],
  ['LOW', { stock: { $gt: 0 }, $expr: { $and: [{ $gt: ['$minStock', 0] }, { $lte: ['$stock', '$minStock'] }] } }],
  ['OVER', { $expr: { $and: [{ $gt: ['$maxStock', 0] }, { $gt: ['$stock', '$maxStock'] }] } }],
  ['REORDER', { $expr: { $and: [{ $gt: ['$minStock', 0] }, { $lte: ['$stock', '$minStock'] }] } }],
]);

const SORTS = new Map<string, string>([
  ['name', 'name'],
  ['stock', 'stock'],
  ['recent', '-createdAt'],
]);

export async function listProducts(req: Request, res: Response) {
  const { page, limit, skip } = pagination(req.query);
  const filter: Record<string, any> = {};

  const active = asString(req.query.active);
  if (active !== 'all') filter.isActive = active !== 'false';

  for (const field of ['brand', 'category'] as const) {
    const v = asString(req.query[field]);
    if (v) {
      if (!isValidObjectId(v)) return res.status(400).json({ message: `${field} inválido` });
      filter[field] = v;
    }
  }

  const searchValue = req.query.search;
  if (searchValue !== undefined && typeof searchValue !== 'string') {
    return res.json({ items: [], total: 0, page, limit });
  }
  const search = asString(searchValue).trim().slice(0, 60);
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: rx }, { sku: rx }, { barcode: rx }, { modelo: rx }, { compatiblePrinters: rx }];
  }

  const statusFilter = STATUS_FILTERS.get(asString(req.query.status).toUpperCase());
  if (statusFilter) Object.assign(filter, statusFilter);

  const sort = SORTS.get(asString(req.query.sort)) ?? 'name';

  const [items, total] = await Promise.all([
    Product.find(filter).populate(POPULATE).sort(sort).skip(skip).limit(limit),
    Product.countDocuments(filter),
  ]);
  res.json({ items, total, page, limit });
}

export async function listAlerts(_req: Request, res: Response) {
  const items = await Product.find({
    isActive: true,
    minStock: { $gt: 0 },
    $expr: { $lte: ['$stock', '$minStock'] },
  })
    .populate(POPULATE)
    .sort({ stock: 1, name: 1 });
  res.json({ items, total: items.length });
}

export async function getProduct(req: Request, res: Response) {
  const id = String(req.params.id);
  if (!isValidObjectId(id)) return res.status(400).json({ message: 'ID inválido' });
  const product = await Product.findById(id).populate(POPULATE);
  if (!product) return res.status(404).json({ message: 'Producto no encontrado' });
  res.json(product);
}

/** Búsqueda exacta para el escáner: coincide con código de barras o SKU. */
export async function getByBarcode(req: Request, res: Response) {
  const code = String(req.params.code).trim().slice(0, 64);
  const product = await Product.findOne({
    isActive: true,
    $or: [{ barcode: code }, { sku: code.toUpperCase() }],
  }).populate(POPULATE);

  if (!product) return res.status(404).json({ message: 'Producto no registrado', code });
  res.json(product);
}

export async function createProduct(req: Request, res: Response) {
  const [brand, category] = await Promise.all([
    Brand.exists({ _id: req.body.brand, isActive: true }),
    Category.exists({ _id: req.body.category, isActive: true }),
  ]);
  if (!brand) return res.status(400).json({ message: 'Marca inválida o inactiva' });
  if (!category) return res.status(400).json({ message: 'Categoría inválida o inactiva' });

  const created = await Product.create(req.body);
  res.locals.audit = {
    action: 'PRODUCT_CREATED', entity: 'product', entityId: String(created._id), meta: { sku: created.sku },
  };
  res.status(201).json(await Product.findById(created._id).populate(POPULATE));
}

export async function updateProduct(req: Request, res: Response) {
  const id = String(req.params.id);
  if (!isValidObjectId(id)) return res.status(400).json({ message: 'ID inválido' });

  const product = await Product.findById(id);
  if (!product) return res.status(404).json({ message: 'Producto no encontrado' });

  const { barcode, ...rest } = req.body;

  if (rest.brand && !(await Brand.exists({ _id: rest.brand, isActive: true }))) {
    return res.status(400).json({ message: 'Marca inválida o inactiva' });
  }
  if (rest.category && !(await Category.exists({ _id: rest.category, isActive: true }))) {
    return res.status(400).json({ message: 'Categoría inválida o inactiva' });
  }

  product.set(rest);
  if (barcode !== undefined) product.set('barcode', barcode === null ? undefined : barcode);

  if (product.maxStock > 0 && product.minStock > product.maxStock) {
    return res.status(400).json({ message: 'El stock mínimo no puede ser mayor que el máximo' });
  }
  await product.save();

  res.locals.audit = {
    action: 'PRODUCT_UPDATED', entity: 'product', entityId: id, meta: { fields: Object.keys(req.body) },
  };
  res.json(await Product.findById(id).populate(POPULATE));
}

export async function deactivateProduct(req: Request, res: Response) {
  const id = String(req.params.id);
  if (!isValidObjectId(id)) return res.status(400).json({ message: 'ID inválido' });

  const product = await Product.findById(id);
  if (!product) return res.status(404).json({ message: 'Producto no encontrado' });
  if (product.stock > 0) {
    return res.status(409).json({ message: 'Aún hay existencias. Registra una salida o ajuste antes de desactivarlo.' });
  }

  product.isActive = false;
  await product.save();
  res.locals.audit = { action: 'PRODUCT_DEACTIVATED', entity: 'product', entityId: id, meta: { sku: product.sku } };
  res.json({ message: 'Producto desactivado' });
}