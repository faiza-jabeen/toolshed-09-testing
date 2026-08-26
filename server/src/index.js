import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tools } from './routes/tools.js';
import { auth } from './routes/auth.js';
import { errorHandler } from './lib/errors.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(cors({
    origin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()),
    credentials: true,
  }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // Development-only latency, so skeletons and spinners are visible while
  // building them rather than flashing past on localhost.
  if (process.env.SLOW_MODE === '1') app.use((_q, _s, next) => setTimeout(next, 900));

  app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'toolshed-state-api' }));
  app.use('/api/auth', auth);
  app.use('/api/tools', tools);

  app.use((_req, res) => res.status(404).json({ error: { message: 'No such endpoint.' } }));
  app.use(errorHandler);
  return app;
}

const isEntrypoint = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isEntrypoint) {
  const port = Number(process.env.PORT || 4000);
  createApp().listen(port, () => console.log(`toolshed-state-api on http://localhost:${port}`));
}
