import { createClient, type RedisClientType } from 'redis';
import type { WsServerMessage } from '../types.js';

export type MatchEventHandler = (matchId: string, message: WsServerMessage) => void;

export interface PubSubAdapter {
  readonly mode: 'memory' | 'redis';
  publish(matchId: string, message: WsServerMessage): Promise<void>;
  subscribe(handler: MatchEventHandler): void;
  close(): Promise<void>;
}

const CHANNEL_PREFIX = 'krikbuzz:match:';

export class InMemoryPubSub implements PubSubAdapter {
  readonly mode = 'memory' as const;
  private handlers = new Set<MatchEventHandler>();

  async publish(matchId: string, message: WsServerMessage): Promise<void> {
    for (const handler of this.handlers) {
      handler(matchId, message);
    }
  }

  subscribe(handler: MatchEventHandler): void {
    this.handlers.add(handler);
  }

  async close(): Promise<void> {
    this.handlers.clear();
  }
}

export class RedisPubSub implements PubSubAdapter {
  readonly mode = 'redis' as const;
  private pubClient: RedisClientType;
  private subClient: RedisClientType;
  private handlers = new Set<MatchEventHandler>();

  constructor(private redisUrl: string) {
    this.pubClient = createClient({ url: redisUrl });
    this.subClient = this.pubClient.duplicate();
  }

  async connect(): Promise<void> {
    this.pubClient.on('error', (err) => console.error('[Redis Pub] Error:', err.message));
    this.subClient.on('error', (err) => console.error('[Redis Sub] Error:', err.message));
    await Promise.all([this.pubClient.connect(), this.subClient.connect()]);

    await this.subClient.pSubscribe(`${CHANNEL_PREFIX}*`, (rawMessage, channel) => {
      try {
        const matchId = channel.slice(CHANNEL_PREFIX.length);
        const parsed = JSON.parse(rawMessage) as WsServerMessage;
        for (const handler of this.handlers) {
          handler(matchId, parsed);
        }
      } catch (err) {
        console.error('[Redis Sub] Failed to parse message:', err);
      }
    });
  }

  async publish(matchId: string, message: WsServerMessage): Promise<void> {
    await this.pubClient.publish(`${CHANNEL_PREFIX}${matchId}`, JSON.stringify(message));
  }

  subscribe(handler: MatchEventHandler): void {
    this.handlers.add(handler);
  }

  async close(): Promise<void> {
    this.handlers.clear();
    await Promise.allSettled([this.pubClient.quit(), this.subClient.quit()]);
  }
}

export async function createPubSub(redisUrl?: string): Promise<PubSubAdapter> {
  if (!redisUrl) {
    return new InMemoryPubSub();
  }
  try {
    const adapter = new RedisPubSub(redisUrl);
    await adapter.connect();
    console.log('[PubSub] Connected to Redis pub/sub for horizontal WebSocket scaling.');
    return adapter;
  } catch (err) {
    console.warn(
      `[PubSub] Redis connection failed (${err instanceof Error ? err.message : 'unknown'}). Falling back to in-memory pub/sub.`
    );
    return new InMemoryPubSub();
  }
}
