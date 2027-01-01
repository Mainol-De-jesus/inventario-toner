import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { sanitizeInput, safeQueryParser } from './middlewares/sanitize';
import { notFound, errorHandler } from './middlewares/error';
import routes from './routes';

export const app = express();

app.set('trust proxy', 1);
app.set('query parser', safeQueryParser);

app.use(helmet());
app.use(cors({ origin: env.clientUrl, credentials: true }));
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());
app.use(sanitizeInput);
app.use(morgan(env.isProd ? 'combined' : 'dev'));

app.use(
  '/api',
  rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false })
);

app.get('/', (_req, res) => res.json({ ok: true, message: 'API de inventario-toner' }));
app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api', routes);

app.use(notFound);
app.use(errorHandler);