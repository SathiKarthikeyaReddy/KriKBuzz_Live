import type { Server as HttpServer } from 'node:http';
import { URL } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import type { Ball, MatchScorecard, WsServerMessage } from '../types.js';
import type { PubSubAdapter } from './pubsub.js';

export interface ReplayDataProvider {
  getBallsSince(matchId: string, sinceSeq: number): Promise<Ball[]>;
  getScorecard(matchId: string): Promise<MatchScorecard | null>;
}

interface ClientState {
  ws: WebSocket;
  matchId: string;
  replaying: boolean;
  lastSentSeq: number;
  pendingLiveQueue: WsServerMessage[];
  isAlive: boolean;
}

export class MatchWebSocketHub {
  private wss: WebSocketServer;
  private rooms = new Map<string, Set<ClientState>>();
  private heartbeatTimer: NodeJS.Timeout;
  private scorecardInFlight = new Map<string, Promise<MatchScorecard | null>>();
  private scorecardCache = new Map<string, { value: MatchScorecard | null; expiresAt: number }>();
  private replayInFlight = new Map<string, Promise<Ball[]>>();
  private replayCache = new Map<string, { value: Ball[]; expiresAt: number }>();

  constructor(
    server: HttpServer,
    private pubsub: PubSubAdapter,
    private replayProvider: ReplayDataProvider
  ) {
    this.wss = new WebSocketServer({ server, path: '/ws' });

    // Listen to pub/sub events from this instance OR any peer instance (via Redis)
    this.pubsub.subscribe((matchId, message) => {
      this.deliverToLocalRoom(matchId, message);
    });

    this.wss.on('connection', (ws, req) => {
      void this.handleConnection(ws, req.url ?? '/ws');
    });

    // Heartbeat keeps stale connections cleaned up cleanly
    this.heartbeatTimer = setInterval(() => {
      for (const clients of this.rooms.values()) {
        for (const client of clients) {
          if (!client.isAlive) {
            client.ws.terminate();
            this.removeClient(client);
            continue;
          }
          client.isAlive = false;
          if (client.ws.readyState === WebSocket.OPEN) {
            client.ws.ping();
          }
        }
      }
    }, 30000);
    this.heartbeatTimer.unref();
  }

  private addClient(client: ClientState): void {
    let set = this.rooms.get(client.matchId);
    if (!set) {
      set = new Set();
      this.rooms.set(client.matchId, set);
    }
    set.add(client);
  }

  private removeClient(client: ClientState): void {
    const set = this.rooms.get(client.matchId);
    if (!set) return;
    set.delete(client);
    if (set.size === 0) {
      this.rooms.delete(client.matchId);
    }
  }

  private sendJson(ws: WebSocket, payload: WsServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private async getCachedScorecard(matchId: string): Promise<MatchScorecard | null> {
    const now = Date.now();
    const cached = this.scorecardCache.get(matchId);
    if (cached && cached.expiresAt > now) return cached.value;

    const existing = this.scorecardInFlight.get(matchId);
    if (existing) return existing;

    const promise = this.replayProvider
      .getScorecard(matchId)
      .then((value) => {
        this.scorecardCache.set(matchId, { value, expiresAt: Date.now() + 1500 });
        return value;
      })
      .finally(() => this.scorecardInFlight.delete(matchId));

    this.scorecardInFlight.set(matchId, promise);
    return promise;
  }

  private async getCachedBallsSince(matchId: string, sinceSeq: number): Promise<Ball[]> {
    const key = `${matchId}:${sinceSeq}`;
    const now = Date.now();
    const cached = this.replayCache.get(key);
    if (cached && cached.expiresAt > now) return cached.value;

    const existing = this.replayInFlight.get(key);
    if (existing) return existing;

    const promise = this.replayProvider
      .getBallsSince(matchId, sinceSeq)
      .then((value) => {
        this.replayCache.set(key, { value, expiresAt: Date.now() + 1500 });
        return value;
      })
      .finally(() => this.replayInFlight.delete(key));

    this.replayInFlight.set(key, promise);
    return promise;
  }

  private async handleConnection(ws: WebSocket, rawUrl: string): Promise<void> {
    let matchId = 'demo';
    let sinceSeq = 0;

    try {
      const parsed = new URL(rawUrl, 'http://localhost');
      const m = parsed.searchParams.get('matchId');
      if (m && m.trim()) matchId = m.trim();
      const s = parsed.searchParams.get('since');
      if (s !== null && s !== '') {
        const n = Number(s);
        if (Number.isFinite(n) && n >= 0) {
          sinceSeq = Math.floor(n);
        }
      }
    } catch {
      // Fallback to defaults
    }

    const state: ClientState = {
      ws,
      matchId,
      replaying: true,
      lastSentSeq: sinceSeq,
      pendingLiveQueue: [],
      isAlive: true,
    };

    // CRITICAL: Register in room in `replaying` mode BEFORE querying DB so zero live events
    // arriving during the DB read are lost!
    this.addClient(state);

    ws.on('pong', () => {
      state.isAlive = true;
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(String(data)) as { type?: string; ts?: number };
        if (msg.type === 'ping') {
          this.sendJson(ws, { type: 'pong', ts: msg.ts ?? Date.now(), serverTime: Date.now() });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => this.removeClient(state));
    ws.on('error', () => this.removeClient(state));

    try {
      const scorecard = await this.getCachedScorecard(matchId);
      if (!scorecard) {
        this.sendJson(ws, { type: 'error', message: `Match "${matchId}" not found` });
        ws.close(1008, 'Match not found');
        this.removeClient(state);
        return;
      }

      this.sendJson(ws, {
        type: 'connected',
        matchId,
        since: sinceSeq,
        replaying: true,
      });

      // Step 2: Fetch & stream every missed ball strictly in ascending seq order
      const missedBalls = await this.getCachedBallsSince(matchId, sinceSeq);
      const sorted = [...missedBalls].sort((a, b) => a.seq - b.seq);

      for (const ball of sorted) {
        if (ws.readyState !== WebSocket.OPEN) break;
        if (ball.seq > state.lastSentSeq) {
          state.lastSentSeq = ball.seq;
          this.sendJson(ws, {
            type: 'ball',
            matchId,
            seq: ball.seq,
            ball,
            scorecard,
            serverTime: Date.now(),
          });
        }
      }

      this.sendJson(ws, {
        type: 'replay_complete',
        matchId,
        lastSeq: state.lastSentSeq,
        replayedCount: sorted.length,
      });

      // Step 3: Drain buffered live messages, strictly deduplicating any seq <= lastSentSeq
      const queued = state.pendingLiveQueue.splice(0, state.pendingLiveQueue.length);
      for (const msg of queued) {
        if (msg.type === 'ball') {
          if (msg.seq <= state.lastSentSeq) continue;
          state.lastSentSeq = msg.seq;
        }
        this.sendJson(ws, msg);
      }

      // Step 4: Flip to live mode
      state.replaying = false;
    } catch (err) {
      console.error('[WS] Error during replay handshake:', err);
      state.replaying = false;
      this.sendJson(ws, { type: 'error', message: 'Failed to replay match history' });
    }
  }

  private deliverToLocalRoom(matchId: string, message: WsServerMessage): void {
    const clients = this.rooms.get(matchId);
    if (!clients || clients.size === 0) return;

    const payload = JSON.stringify(message);
    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      if (client.replaying) {
        client.pendingLiveQueue.push(message);
        continue;
      }

      if (message.type === 'ball') {
        if (message.seq <= client.lastSentSeq) continue;
        client.lastSentSeq = message.seq;
      }

      client.ws.send(payload);
    }
  }

  async broadcast(matchId: string, message: WsServerMessage): Promise<void> {
    await this.pubsub.publish(matchId, message);
  }

  getConnectedCount(matchId?: string): number {
    if (matchId) return this.rooms.get(matchId)?.size ?? 0;
    let total = 0;
    for (const set of this.rooms.values()) total += set.size;
    return total;
  }

  async close(): Promise<void> {
    clearInterval(this.heartbeatTimer);
    for (const clients of this.rooms.values()) {
      for (const client of clients) {
        client.ws.close(1001, 'Server shutting down');
      }
    }
    this.rooms.clear();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
  }
}
