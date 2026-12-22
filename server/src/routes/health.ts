import { Router } from 'express';
import type { AiProvider } from '../ai/provider.js';
import type { DatabaseAdapter } from '../db/adapter.js';
import type { PubSubAdapter } from '../ws/pubsub.js';

export function createHealthRouter(
  db: DatabaseAdapter,
  ai: AiProvider,
  pubsub: PubSubAdapter,
  getWsCount: () => number
): Router {
  const router = Router();

  router.get('/health', async (_req, res) => {
    let dbOk = true;
    try {
      await db.query('SELECT 1 AS ok');
    } catch {
      dbOk = false;
    }

    res.status(dbOk ? 200 : 503).json({
      status: dbOk ? 'ok' : 'error',
      db: db.dialect,
      pubsub: pubsub.mode,
      aiProvider: ai.name,
      aiModel: ai.model,
      wsConnections: getWsCount(),
      uptimeSec: Math.round(process.uptime()),
    });
  });

  return router;
}
