import { Request, Response } from 'express';
import { Model, isValidObjectId } from 'mongoose';
import { Product } from '../models/Product';
import { asString, escapeRegex } from '../utils/query';

export function catalogController(M: Model<any>, entity: 'BRAND' | 'CATEGORY', refField: 'brand' | 'category') {
  return {
    async list(req: Request, res: Response) {
      const filter: Record<string, unknown> = {};
      if (asString(req.query.all) !== 'true') filter.isActive = true; // por defecto, solo activas (para listas desplegables)
      const search = asString(req.query.search).trim().slice(0, 60);
      if (search) filter.name = new RegExp(escapeRegex(search), 'i');
      res.json(await M.find(filter).sort({ name: 1 }).collation({ locale: 'es' }));
    },

    async create(req: Request, res: Response) {
      const doc = await M.create(req.body);
      res.locals.audit = { action: `${entity}_CREATED`, entity: entity.toLowerCase(), entityId: String(doc._id) };
      res.status(201).json(doc);
    },

    async update(req: Request, res: Response) {
      const id = String(req.params.id);
      if (!isValidObjectId(id)) return res.status(400).json({ message: 'ID inválido' });
      const doc = await M.findById(id);
      if (!doc) return res.status(404).json({ message: 'No encontrado' });

      doc.set(req.body);
      await doc.save();
      res.locals.audit = {
        action: `${entity}_UPDATED`, entity: entity.toLowerCase(), entityId: id,
        meta: { fields: Object.keys(req.body) },
      };
      res.json(doc);
    },

    async remove(req: Request, res: Response) {
      const id = String(req.params.id);
      if (!isValidObjectId(id)) return res.status(400).json({ message: 'ID inválido' });

      if (await Product.countDocuments({ [refField]: id })) {
        return res.status(409).json({ message: 'Tiene productos asociados. Desactívalo en lugar de eliminarlo.' });
      }
      const result = await M.deleteOne({ _id: id });
      if (!result.deletedCount) return res.status(404).json({ message: 'No encontrado' });

      res.locals.audit = { action: `${entity}_DELETED`, entity: entity.toLowerCase(), entityId: id };
      res.json({ message: 'Eliminado' });
    },
  };
}