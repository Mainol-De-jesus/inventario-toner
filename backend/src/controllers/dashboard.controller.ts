import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { Product } from '../models/Product';
import { Movement } from '../models/Movement';
import { User } from '../models/User';
import { AuditLog } from '../models/AuditLog';

const TZ = 'America/Santo_Domingo';
const TZ_OFFSET = '-04:00'; // República Dominicana no usa horario de verano
const DAY = 86_400_000;

const ymd = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD
const startOfToday = () => new Date(`${ymd(new Date())}T00:00:00${TZ_OFFSET}`);

const isLow = { $and: [{ $gt: ['$minStock', 0] }, { $lte: ['$stock', '$minStock'] }] };

async function stockSection() {
  const [agg] = await Product.aggregate([
    { $match: { isActive: true } },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              products: { $sum: 1 },
              units: { $sum: '$stock' },
              out: { $sum: { $cond: [{ $eq: ['$stock', 0] }, 1, 0] } },
              low: { $sum: { $cond: [{ $and: [{ $gt: ['$stock', 0] }, isLow] }, 1, 0] } },
              over: {
                $sum: { $cond: [{ $and: [{ $gt: ['$maxStock', 0] }, { $gt: ['$stock', '$maxStock'] }] }, 1, 0] },
              },
              toBuy: {
                $sum: {
                  $cond: [
                    isLow,
                    {
                      $max: [
                        0,
                        {
                          $subtract: [
                            { $cond: [{ $gt: ['$requiredQty', 0] }, '$requiredQty', '$maxStock'] },
                            '$stock',
                          ],
                        },
                      ],
                    },
                    0,
                  ],
                },
              },
            },
          },
        ],
        byCategory: [
          { $group: { _id: '$category', units: { $sum: '$stock' }, products: { $sum: 1 } } },
          { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'c' } },
          { $project: { _id: 0, name: { $ifNull: [{ $first: '$c.name' }, 'Sin categoría'] }, units: 1, products: 1 } },
          { $sort: { units: -1 } },
        ],
      },
    },
  ]);

  const t = agg.totals[0] ?? {};
  const critical = await Product.find({ isActive: true, minStock: { $gt: 0 }, $expr: { $lte: ['$stock', '$minStock'] } })
    .populate('brand', 'name')
    .sort({ stock: 1, name: 1 })
    .limit(8);

  return {
    products: t.products ?? 0,
    units: t.units ?? 0,
    out: t.out ?? 0,
    low: t.low ?? 0,
    over: t.over ?? 0,
    toBuy: t.toBuy ?? 0,
    byCategory: agg.byCategory,
    critical: critical.map((p: any) => ({
      id: p._id, sku: p.sku, name: p.name, brand: p.brand?.name,
      stock: p.stock, minStock: p.minStock, toBuy: p.toBuy, status: p.stockStatus,
    })),
  };
}

async function movementsSection() {
  const today0 = startOfToday();
  const from14 = new Date(today0.getTime() - 13 * DAY);
  const from30 = new Date(today0.getTime() - 29 * DAY);

  const [todayAgg, seriesAgg, top, byDept, methods, recent] = await Promise.all([
    Movement.aggregate([
      { $match: { createdAt: { $gte: today0 } } },
      { $group: { _id: '$type', units: { $sum: '$quantity' }, ops: { $sum: 1 } } },
    ]),
    Movement.aggregate([
      { $match: { createdAt: { $gte: from14 }, type: { $in: ['IN', 'OUT'] } } },
      {
        $group: {
          _id: { d: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TZ } }, t: '$type' },
          units: { $sum: '$quantity' },
        },
      },
    ]),
    Movement.aggregate([
      { $match: { createdAt: { $gte: from30 }, type: 'OUT' } },
      { $group: { _id: '$product', units: { $sum: '$quantity' } } },
      { $sort: { units: -1 } },
      { $limit: 5 },
      { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'p' } },
      { $project: { _id: 0, units: 1, name: { $first: '$p.name' }, sku: { $first: '$p.sku' } } },
    ]),
    Movement.aggregate([
      { $match: { createdAt: { $gte: from30 }, type: 'OUT', department: { $exists: true } } },
      { $group: { _id: '$department', units: { $sum: '$quantity' } } },
      { $sort: { units: -1 } },
      { $limit: 6 },
      { $project: { _id: 0, name: '$_id', units: 1 } },
    ]),
    Movement.aggregate([
      { $match: { createdAt: { $gte: from30 } } },
      { $group: { _id: '$method', n: { $sum: 1 } } },
    ]),
    Movement.find().sort({ createdAt: -1 }).limit(8).populate('product', 'sku name').populate('user', 'name'),
  ]);

  // Serie continua de 14 días (los días sin movimiento quedan en 0)
  const days = new Map<string, { in: number; out: number }>();
  for (let i = 13; i >= 0; i--) days.set(ymd(new Date(today0.getTime() - i * DAY)), { in: 0, out: 0 });
  for (const r of seriesAgg) {
    const slot = days.get(r._id.d);
    if (slot) slot[r._id.t === 'IN' ? 'in' : 'out'] = r.units;
  }

  const g = (t: string) => todayAgg.find((x: any) => x._id === t);
  const n = (m: string) => methods.find((x: any) => x._id === m)?.n ?? 0;

  return {
    today: {
      in: g('IN')?.units ?? 0,
      out: g('OUT')?.units ?? 0,
      ops: todayAgg.reduce((a: number, x: any) => a + x.ops, 0),
    },
    series: [...days].map(([date, v]) => ({ date, ...v })),
    topProducts: top,
    byDepartment: byDept,
    methods: { scan: n('SCAN'), manual: n('MANUAL') },
    recent: recent.map((m: any) => ({
      id: m._id, type: m.type, delta: m.delta, product: m.product?.name, sku: m.product?.sku,
      user: m.user?.name, department: m.department, reason: m.reason, createdAt: m.createdAt,
    })),
  };
}

async function usersSection() {
  const [total, active, locked, lockedList] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ isActive: true }),
    User.countDocuments({ isLocked: true }),
    User.find({ isLocked: true }).select('name email').limit(5),
  ]);
  return {
    total, active, locked,
    lockedList: lockedList.map((u: any) => ({ id: u._id, name: u.name, email: u.email })),
  };
}

const SECURITY_ACTIONS = [
  'LOGIN_FAIL', 'USER_LOCKED', 'USER_UNLOCKED', 'ACCESS_DENIED', 'PASSWORD_RESET_REQUESTED',
  'PASSWORD_RESET_DONE', 'USER_PASSWORD_RESET_BY_ADMIN', 'ADMIN_PASSWORD_RESET_CLI',
];

async function securitySection() {
  const since = new Date(Date.now() - DAY);
  const [failed, denied, recent] = await Promise.all([
    AuditLog.countDocuments({ action: 'LOGIN_FAIL', createdAt: { $gte: since } }),
    AuditLog.countDocuments({ action: 'ACCESS_DENIED', createdAt: { $gte: since } }),
    AuditLog.find({ action: { $in: SECURITY_ACTIONS } }).sort({ createdAt: -1 }).limit(8).lean(),
  ]);
  return {
    failedLogins24h: failed,
    denied24h: denied,
    recent: recent.map((a: any) => ({ id: a._id, action: a.action, email: a.email, ip: a.ip, createdAt: a.createdAt })),
  };
}

async function mineSection(userId: Types.ObjectId) {
  const today0 = startOfToday();
  const [r] = await Movement.aggregate([
    { $match: { user: userId, createdAt: { $gte: new Date(today0.getTime() - 6 * DAY) } } },
    {
      $facet: {
        today: [
          { $match: { createdAt: { $gte: today0 } } },
          { $group: { _id: null, ops: { $sum: 1 }, units: { $sum: '$quantity' } } },
        ],
        week: [{ $group: { _id: null, ops: { $sum: 1 }, units: { $sum: '$quantity' } } }],
      },
    },
  ]);
  const pick = (a: any[]) => ({ ops: a[0]?.ops ?? 0, units: a[0]?.units ?? 0 });
  return { today: pick(r.today), week: pick(r.week) };
}

export async function getDashboard(req: Request, res: Response) {
  const granted: string[] = req.user.role.permissions;
  const can = (p: string) => granted.includes(p);

  const scope = {
    stock: can('stock:read'),
    movements: can('movement:read'),
    users: can('user:read'),
    security: can('audit:read'),
  };

  const [stock, movements, users, security, mine] = await Promise.all([
    scope.stock ? stockSection() : undefined,
    scope.movements ? movementsSection() : undefined,
    scope.users ? usersSection() : undefined,
    scope.security ? securitySection() : undefined,
    can('movement:in') || can('movement:out') ? mineSection(req.user._id) : undefined,
  ]);

  res.json({ generatedAt: new Date(), scope, stock, movements, users, security, mine });
}