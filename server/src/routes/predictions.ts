import { Router } from 'express';
import { z } from 'zod';
import type { AuthService } from '../services/auth.js';
import type { MatchService } from '../services/match.js';
import { PredictionError, type PredictionService } from '../services/prediction.js';

const predictionSchema = z.object({
  innings: z.coerce.number().int().refine((v) => v === 1 || v === 2, {
    message: 'innings must be 1 or 2',
  }),
  over: z.coerce.number().int().min(1, 'over must be >= 1'),
  bucket: z.enum(['0-5', '6-10', '11+'], {
    errorMap: () => ({ message: 'bucket must be one of: 0-5, 6-10, 11+' }),
  }),
});

export function createPredictionsRouter(
  matches: MatchService,
  predictions: PredictionService,
  auth: AuthService
): Router {
  const router = Router();

  router.post('/matches/:id/predictions', auth.requireAuth, async (req, res) => {
    const match = await matches.getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const parsed = predictionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid prediction payload' });
      return;
    }

    try {
      const prediction = await predictions.createPrediction(
        match,
        req.user!,
        parsed.data.innings as 1 | 2,
        parsed.data.over,
        parsed.data.bucket
      );
      res.status(201).json({ prediction });
    } catch (err) {
      if (err instanceof PredictionError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      console.error('[Prediction error]', err);
      res.status(500).json({ error: 'Unable to save prediction' });
    }
  });

  router.get('/matches/:id/predictions/me', auth.requireAuth, async (req, res) => {
    const match = await matches.getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const items = await predictions.getUserPredictions(match.id, req.user!.sub);
    res.json({ predictions: items });
  });

  router.get('/matches/:id/leaderboard', async (req, res) => {
    const match = await matches.getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const leaderboard = await predictions.getLeaderboard(match.id);
    res.json({ leaderboard });
  });

  return router;
}
