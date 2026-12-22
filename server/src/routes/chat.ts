import { Router } from 'express';
import { z } from 'zod';
import type { AuthService } from '../services/auth.js';
import { ChatError, type ChatService } from '../services/chat.js';
import type { MatchService } from '../services/match.js';
import type { BroadcastFn } from '../services/match.js';

const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message text is required').max(400, 'Max 400 characters'),
});

export function createChatRouter(
  matches: MatchService,
  chat: ChatService,
  auth: AuthService,
  broadcast: BroadcastFn
): Router {
  const router = Router();

  router.get('/matches/:id/chat', async (req, res) => {
    const match = await matches.getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const limit = Number(req.query.limit ?? 60);
    const messages = await chat.getRecentMessages(match.id, Number.isFinite(limit) ? limit : 60);
    res.json({ messages });
  });

  router.post('/matches/:id/chat', auth.requireAuth, async (req, res) => {
    const match = await matches.getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid chat message' });
      return;
    }

    try {
      const message = await chat.postMessage(match.id, req.user!, parsed.data.text);
      await broadcast(match.id, { type: 'chat', matchId: match.id, message });
      res.status(201).json({ message });
    } catch (err) {
      if (err instanceof ChatError) {
        if (err.retryAfterSec) {
          res.setHeader('Retry-After', String(err.retryAfterSec));
        }
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      console.error('[Chat error]', err);
      res.status(500).json({ error: 'Unable to post message' });
    }
  });

  return router;
}
