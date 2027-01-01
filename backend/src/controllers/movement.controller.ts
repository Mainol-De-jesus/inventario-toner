import { Request, Response } from 'express';
import mongoose, { isValidObjectId } from 'mongoose';
import { Product } from '../models/Product';
import { Movement, MOVEMENT_TYPES, MOVEMENT_METHODS } from '../models/Movement';
import { HttpError } from '../utils/httpError';
import { randomToken } from '../utils/hash';
import { asString, escapeRegex, pagination } from '../utils/query';
import { dateRange } from '../utils/query';
import { EXPORT_LIMIT, fmtDate, sendCsv, toCsv } from '../utils/csv';
import { logAudit } from '../services/audit.service';

const POPULATE = [
  { path: 'product', select: 'sku barcode name modelo' },
  { path: 'user', select: 'name' },
];

export async function createMovement(req: Request, res: Response) {
  const { type, method, reason, items, requestId, department, printer, receivedBy, supplier, reference, notes } =
    req.body;

  const batchId: string = requestId ?? randomToken(12);
  const alerts: Array<Record<string, unknown>> = [];
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      alerts.length = 0; // por si la transacción se reintenta

      for (let line = 0; line < items.length; line++) {
        const it = items[line];
        const label: string = it.barcode ?? it.product;

        // 1. Resolver el producto (por código de barras/SKU o por ID)
        const lookup = it.product
          ? { _id: it.product, isActive: true }
          : { isActive: true, $or: [{ barcode: it.barcode }, { sku: String(it.barcode).toUpperCase() }] };
        const found = await Product.findOne(lookup).select('sku name stock').session(session);
        if (!found) throw new HttpError(404, `Producto no registrado: ${label}`);

        // 2. Calcular el cambio
        const delta = type === 'IN' ? it.quantity : type === 'OUT' ? -it.quantity : it.quantity;

        // 3. Actualización atómica: nunca deja el stock negativo
        const cond: Record<string, unknown> = { _id: found._id, isActive: true };
        if (delta < 0) cond.stock = { $gte: -delta };

        const updated = await Product.findOneAndUpdate(cond, { $inc: { stock: delta } }, { new: true, session });
        if (!updated) {
          throw new HttpError(
            409,
            `Stock insuficiente para ${found.sku}: disponible ${found.stock}, solicitado ${-delta}`
          );
        }

        // 4. Registrar el movimiento
        await Movement.create(
          [
            {
              batchId, line, product: found._id, type, method, reason,
              quantity: Math.abs(delta), delta,
              stockBefore: updated.stock - delta, stockAfter: updated.stock,
              user: req.user._id,
              department, printer, receivedBy, supplier, reference, notes,
            },
          ],
          { session }
        );

        const status = (updated as any).stockStatus;
        if (status === 'LOW' || status === 'OUT') {
          alerts.push({
            sku: updated.sku, name: updated.name, stock: updated.stock,
            minStock: updated.minStock, toBuy: (updated as any).toBuy, status,
          });
        }
      }
    });
  } catch (err: any) {
    // Solicitud repetida (doble clic / reintento): devuelve lo ya registrado
    if (err?.code === 11000 && requestId) {
      const prior = await Movement.find({ batchId, user: req.user._id }).populate(POPULATE).sort('line');
      if (prior.length) return res.status(200).json({ batchId, duplicated: true, movements: prior, alerts: [] });
      return res.status(409).json({ message: 'El identificador de solicitud ya fue utilizado' });
    }
    throw err;
  } finally {
    await session.endSession();
  }

  const movements = await Movement.find({ batchId }).populate(POPULATE).sort('line');

  res.locals.audit = {
    action: `MOVEMENT_${type}`,
    entity: 'movement',
    entityId: batchId,
    meta: {
      method, reason, department,
      items: movements.map((m: any) => ({ sku: m.product?.sku, delta: m.delta })),
    },
  };
  res.status(201).json({ batchId, movements, alerts });
}

async function buildFilter(req: Request) {
  const filter: Record<string, any> = {};

  const type = asString(req.query.type).toUpperCase();
  if ((MOVEMENT_TYPES as readonly string[]).includes(type)) filter.type = type;

  const method = asString(req.query.method).toUpperCase();
  if ((MOVEMENT_METHODS as readonly string[]).includes(method)) filter.method = method;

  for (const f of ['product', 'user'] as const) {
    const v = asString(req.query[f]);
    if (v) {
      if (!isValidObjectId(v)) throw new HttpError(400, `${f} inválido`);
      filter[f] = v;
    }
  }

  const dept = asString(req.query.department).trim().slice(0, 80);
  if (dept) filter.department = new RegExp(escapeRegex(dept), 'i');

  const batch = asString(req.query.batch).trim().slice(0, 64);
  if (batch) filter.batchId = batch;

  const range = dateRange(req.query);
  if (range) filter.createdAt = range;

  // Búsqueda por producto (nombre, SKU, código o modelo)
  const search = asString(req.query.search).trim().slice(0, 60);
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    const ids = await Product.find({ $or: [{ name: rx }, { sku: rx }, { barcode: rx }, { modelo: rx }] })
      .select('_id')
      .limit(500)
      .lean();
    filter.$and = [{ product: { $in: ids.map((p) => p._id) } }];
  }
  return filter;
}

export async function listMovements(req: Request, res: Response) {
  const { page, limit, skip } = pagination(req.query, 25, 200);
  const filter = await buildFilter(req);

  const [items, total] = await Promise.all([
    Movement.find(filter).populate(POPULATE).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Movement.countDocuments(filter),
  ]);
  res.json({ items, total, page, limit });
}

const TYPE_ES: Record<string, string> = { IN: 'Entrada', OUT: 'Salida', ADJUST: 'Ajuste' };

export async function exportMovements(req: Request, res: Response) {
  const filter = await buildFilter(req);
  const rows = await Movement.find(filter).populate(POPULATE).sort({ createdAt: -1 }).limit(EXPORT_LIMIT).lean();

  const csv = toCsv(
    ['Fecha', 'Tipo', 'Producto', 'SKU', 'Código de barras', 'Modelo', 'Cantidad', 'Stock antes', 'Stock después',
     'Motivo', 'Captura', 'Área', 'Impresora/equipo', 'Recibe', 'Proveedor', 'Referencia', 'Notas', 'Usuario', 'Lote'],
    rows.map((m: any) => [
      fmtDate(m.createdAt), TYPE_ES[m.type] ?? m.type, m.product?.name, m.product?.sku, m.product?.barcode, m.product?.modelo,
      m.delta, m.stockBefore, m.stockAfter, m.reason, m.method === 'SCAN' ? 'Escáner' : 'Manual',
      m.department, m.printer, m.receivedBy, m.supplier, m.reference, m.notes, m.user?.name, m.batchId,
    ])
  );
  await logAudit(req, 'MOVEMENTS_EXPORTED', { meta: { rows: rows.length } });
  sendCsv(res, 'movimientos', csv);
}