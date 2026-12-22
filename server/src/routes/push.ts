import { Router } from 'express';
import { z } from 'zod';
import type { AuthService } from '../services/auth.js';
import type { PushNotificationService } from '../services/push.js';

const subscribeSchema = z.object({
  matchId: z.string().min(1).default('demo'),
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({
      p256dh: z.string().min(1),
      auth: z.string().min(1),
    }),
  }),
});

export function createPushRouter(push: PushNotificationService, auth: AuthService): Router {
  const router = Router();

  router.get('/push/vapid-key', (_req, res) => {
    res.json({
      enabled: push.enabled,
      publicKey: push.getPublicKey(),
    });
  });

  router.post('/push/subscribe', auth.optionalAuth, async (req, res) => {
    if (!push.enabled) {
      res.status(503).json({ error: 'Web Push VAPID keys are not configured on this server.' });
      return;
    }
    const parsed = subscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid push subscription payload' });
      return;
    }
    await push.subscribe(parsed.data.matchId, req.user?.sub ?? null, parsed.data.subscription);
    res.status(201).json({ subscribed: true });
  });

  return router;
}
