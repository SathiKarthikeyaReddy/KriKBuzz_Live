import { Router } from 'express';
import { z } from 'zod';
import type { AuthService } from '../services/auth.js';
import type { MatchService } from '../services/match.js';

const simulateSchema = z
  .object({
    outcome: z
      .enum(['random', 'dot', 'single', 'double', 'triple', 'four', 'six', 'wicket', 'wide', 'no_ball'])
      .optional(),
    count: z.coerce.number().int().min(1).max(12).optional(),
  })
  .optional();

export function createMatchesRouter(matches: MatchService, auth: AuthService): Router {
  const router = Router();

  router.get('/matches', async (_req, res) => {
    const list = await matches.listMatches();
    res.json({ matches: list });
  });

  router.get('/matches/:id', async (req, res) => {
    const match = await matches.getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const scorecard = await matches.getScorecard(match.id);
    const summaries = await matches.getInningsSummaries(match.id);
    res.json({ match, scorecard, summaries });
  });

  router.get('/matches/:id/balls', async (req, res) => {
    const match = await matches.getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const sinceRaw = req.query.since;
    const since = sinceRaw !== undefined ? Number(sinceRaw) : 0;
    if (!Number.isFinite(since) || since < 0) {
      res.status(400).json({ error: 'Query param "since" must be a non-negative integer.' });
      return;
    }
    const limitRaw = req.query.limit;
    const limit = limitRaw !== undefined ? Number(limitRaw) : 500;
    const balls = await matches.getBallsSince(match.id, since, Number.isFinite(limit) ? limit : 500);
    res.json({ balls, lastSeq: match.lastSeq });
  });

  router.get('/matches/:id/scorecard', async (req, res) => {
    const scorecard = await matches.getScorecard(req.params.id);
    if (!scorecard) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json({ scorecard });
  });

  router.get('/matches/:id/summaries', async (req, res) => {
    const match = await matches.getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const summaries = await matches.getInningsSummaries(match.id);
    res.json({ summaries });
  });

  // Brief contract: POST /api/matches/:id/simulate is ADMIN ONLY
  router.post(
    '/matches/:id/simulate',
    auth.requireAuth,
    auth.requireRole('admin'),
    async (req, res) => {
      const match = await matches.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }

      const parsed = simulateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid simulate options' });
        return;
      }

      const count = parsed.data?.count ?? 1;
      const outcome = parsed.data?.outcome ?? 'random';
      const balls = [];
      let latestScorecard = null;

      for (let i = 0; i < count; i++) {
        const result = await matches.simulateNextBall(match.id, {
          outcome,
          autoLoop: true,
          skipCooldown: true,
        });
        if ('ball' in result) {
          balls.push(result.ball);
          latestScorecard = result.scorecard;
        } else {
          latestScorecard = result.scorecard;
        }
      }

      res.status(201).json({
        ball: balls[balls.length - 1] ?? null,
        balls,
        scorecard: latestScorecard,
      });
    }
  );

  return router;
}
