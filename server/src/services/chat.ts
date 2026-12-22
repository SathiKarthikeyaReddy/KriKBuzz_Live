import crypto from 'node:crypto';
import { moderateChatMessage } from '../ai/moderation.js';
import type { AiProvider } from '../ai/provider.js';
import type { DatabaseAdapter } from '../db/adapter.js';
import type { ChatMessage, UserRole } from '../types.js';

export class ChatError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public retryAfterSec?: number
  ) {
    super(message);
    this.name = 'ChatError';
  }
}

export class SlidingWindowRateLimiter {
  private buckets = new Map<string, number[]>();

  constructor(
    private maxRequests: number,
    private windowMs: number
  ) {}

  check(key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number; remaining: number } {
    const cutoff = now - this.windowMs;
    const timestamps = (this.buckets.get(key) ?? []).filter((t) => t > cutoff);

    if (timestamps.length >= this.maxRequests) {
      const oldest = timestamps[0];
      const retryAfterMs = Math.max(100, this.windowMs - (now - oldest));
      this.buckets.set(key, timestamps);
      return {
        allowed: false,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
        remaining: 0,
      };
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: Math.max(0, this.maxRequests - timestamps.length),
    };
  }

  reset(key?: string): void {
    if (key) this.buckets.delete(key);
    else this.buckets.clear();
  }
}

interface ChatRow {
  id: string;
  match_id: string;
  user_id: string;
  user_name: string;
  user_role: UserRole;
  text: string;
  created_at: string;
}

function toChatMessage(r: ChatRow): ChatMessage {
  return {
    id: r.id,
    matchId: r.match_id,
    userId: r.user_id,
    userName: r.user_name,
    userRole: r.user_role,
    text: r.text,
    createdAt: r.created_at,
  };
}

export class ChatService {
  // Brief M5: 5 messages per 10 seconds
  readonly rateLimiter = new SlidingWindowRateLimiter(5, 10_000);

  constructor(
    private db: DatabaseAdapter,
    private ai: AiProvider
  ) {}

  async getRecentMessages(matchId: string, limit = 60): Promise<ChatMessage[]> {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    const res = await this.db.query<ChatRow>(
      `SELECT * FROM (
         SELECT * FROM chat_messages
         WHERE match_id = $1
         ORDER BY created_at DESC
         LIMIT $2
       ) sub ORDER BY created_at ASC`,
      [matchId, safeLimit]
    );
    return res.rows.map(toChatMessage);
  }

  async postMessage(
    matchId: string,
    user: { sub: string; name: string; role: UserRole },
    text: string
  ): Promise<ChatMessage> {
    const trimmed = text.trim();
    if (!trimmed) {
      throw new ChatError(400, 'Message text cannot be empty.');
    }
    if (trimmed.length > 400) {
      throw new ChatError(400, 'Message must be 400 characters or fewer.');
    }

    // 1. Sliding-window rate limit (5 messages per 10 seconds per user)
    const rate = this.rateLimiter.check(`${user.sub}:${matchId}`);
    if (!rate.allowed) {
      throw new ChatError(
        429,
        `Rate limit exceeded: max 5 messages per 10 seconds. Try again in ${rate.retryAfterSec}s.`,
        rate.retryAfterSec
      );
    }

    // 2. AI + rule-based moderation (returns HTTP 422 on abuse)
    const mod = await moderateChatMessage(this.ai, trimmed);
    if (!mod.allowed) {
      throw new ChatError(
        422,
        mod.reason || 'Message blocked by moderation policy for abusive content.'
      );
    }

    const id = `chat-${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();

    await this.db.execute(
      `INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [id, matchId, user.sub, user.name, user.role, trimmed, createdAt]
    );

    return {
      id,
      matchId,
      userId: user.sub,
      userName: user.name,
      userRole: user.role,
      text: trimmed,
      createdAt,
    };
  }
}
