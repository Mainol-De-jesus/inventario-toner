import mongoose from 'mongoose';
import { connectDB } from '../config/db';
import { Brand } from '../models/Brand';
import { Category } from '../models/Category';

const BRANDS = ['HP', 'Brother', 'Canon', 'Epson', 'Lexmark', 'Xerox', 'Samsung', 'Ricoh', 'Kyocera',
  'Dell', 'Lenovo', 'Cisco', 'Logitech'];

const CATEGORIES: Array<[string, 'CONSUMIBLE' | 'EQUIPO' | 'ACCESORIO']> = [
  ['Tóner', 'CONSUMIBLE'], ['Cartucho de tinta', 'CONSUMIBLE'], ['Tambor / Drum', 'CONSUMIBLE'],
  ['Impresora', 'EQUIPO'], ['Laptop', 'EQUIPO'], ['Monitor', 'EQUIPO'], ['Equipo de red', 'EQUIPO'],
  ['Teclado', 'ACCESORIO'], ['Mouse', 'ACCESORIO'], ['Cables y adaptadores', 'ACCESORIO'],
];

const collation = { locale: 'es', strength: 1 as const };

(async () => {
  await connectDB();
  for (const name of BRANDS) {
    await Brand.updateOne({ name }, { $setOnInsert: { name, isActive: true } }, { upsert: true, collation });
  }
  for (const [name, kind] of CATEGORIES) {
    await Category.updateOne({ name }, { $setOnInsert: { name, kind, isActive: true } }, { upsert: true, collation });
  }
  console.log(`Marcas: ${BRANDS.length} | Categorías: ${CATEGORIES.length}`);
  await mongoose.disconnect();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});