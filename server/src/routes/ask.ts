import { Router } from 'express';
import { z } from 'zod';
import { askTheMatch } from '../ai/ask.js';
import type { AiProvider } from '../ai/provider.js';
import { computeMatchScorecard } from '../cricket/engine.js';
import type { MatchService } from '../services/match.js';

const askSchema = z.object({
  question: z.string().trim().min(2, 'Please enter a question').max(300),
});

export function createAskRouter(matches: MatchService, ai: AiProvider): Router {
  const router = Router();

  router.post('/matches/:id/ask', async (req, res) => {
    const match = await matches.getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid question' });
      return;
    }

    const cycleBalls = await matches.getCycleBalls(match.id, match.currentCycle);
    const scorecard = computeMatchScorecard(match, cycleBalls);
    const result = await askTheMatch(ai, match, scorecard, cycleBalls, parsed.data.question);
    res.json(result);
  });

  return router;
}
