import type {
  Ball,
  ChatMessage,
  ConnectionStatus,
  InningsSummary,
  LeaderboardEntry,
  MatchScorecard,
  PredictionBucket,
} from '../types';

export interface WsCallbacks {
  onStatus: (status: ConnectionStatus, replayedCount?: number) => void;
  onLatency: (ms: number) => void;
  onBall: (ball: Ball, scorecard: MatchScorecard, isReplay: boolean) => void;
  onCommentary: (seq: number, commentary: string, source: 'ai' | 'template') => void;
  onChat: (message: ChatMessage) => void;
  onPredictionScored: (payload: {
    innings: 1 | 2;
    over: number;
    actualRuns: number;
    actualBucket: PredictionBucket;
    leaderboard: LeaderboardEntry[];
  }) => void;
  onInningsSummary: (summary: InningsSummary) => void;
  onMatchStatus: (scorecard: MatchScorecard) => void;
}

function resolveWsUrl(matchId: string, since: number): string {
  const explicitBase = (import.meta.env.VITE_WS_URL as string | undefined)?.replace(/\/+$/, '');
  if (explicitBase) {
    return `${explicitBase}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
}

export class MatchWsClient {
  private ws: WebSocket | null = null;
  private closed = false;
  private attempt = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private isReplaying = false;

  constructor(
    private matchId: string,
    private getLastSeq: () => number,
    private cb: WsCallbacks
  ) {
    this.connect();
  }

  private connect(): void {
    if (this.closed) return;

    if (!navigator.onLine) {
      this.cb.onStatus('offline');
      return;
    }

    const since = this.getLastSeq();
    this.cb.onStatus(this.attempt === 0 ? 'connecting' : 'reconnecting');

    try {
      const ws = new WebSocket(resolveWsUrl(this.matchId, since));
      this.ws = ws;

      ws.onopen = () => {
        this.attempt = 0;
        this.isReplaying = true;
        this.cb.onStatus('replaying');
        this.startPing();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          switch (msg.type) {
            case 'connected':
              this.isReplaying = Boolean(msg.replaying);
              if (this.isReplaying) this.cb.onStatus('replaying');
              break;
            case 'replay_complete':
              this.isReplaying = false;
              this.cb.onStatus('live', Number(msg.replayedCount ?? 0));
              break;
            case 'ball': {
              if (msg.serverTime) {
                const diff = Math.max(0, Date.now() - Number(msg.serverTime));
                if (diff < 60_000) this.cb.onLatency(diff);
              }
              this.cb.onBall(msg.ball as Ball, msg.scorecard as MatchScorecard, this.isReplaying);
              break;
            }
            case 'commentary':
              this.cb.onCommentary(Number(msg.seq), String(msg.commentary), msg.source);
              break;
            case 'chat':
              this.cb.onChat(msg.message as ChatMessage);
              break;
            case 'prediction_scored':
              this.cb.onPredictionScored({
                innings: msg.innings,
                over: msg.over,
                actualRuns: msg.actualRuns,
                actualBucket: msg.actualBucket,
                leaderboard: msg.leaderboard,
              });
              break;
            case 'innings_summary':
              this.cb.onInningsSummary(msg.summary as InningsSummary);
              break;
            case 'match_status':
              this.cb.onMatchStatus(msg.scorecard as MatchScorecard);
              break;
            case 'pong':
              if (typeof msg.ts === 'number') {
                this.cb.onLatency(Math.max(1, Date.now() - msg.ts));
              }
              break;
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onclose = () => {
        this.stopPing();
        if (this.closed) return;
        this.scheduleReconnect();
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = window.setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
      }
    }, 10_000);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.closed) return;
    if (!navigator.onLine) {
      this.cb.onStatus('offline');
      return;
    }
    this.attempt += 1;
    // Exponential backoff with jitter (capped at 10s)
    const base = Math.min(10_000, 600 * Math.pow(1.7, Math.min(this.attempt, 6)));
    const delay = Math.round(base + Math.random() * 400);
    this.cb.onStatus('reconnecting');
    this.reconnectTimer = window.setTimeout(() => this.connect(), delay);
  }

  forceReconnect(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.attempt = 0;
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.connect();
  }

  close(): void {
    this.closed = true;
    this.stopPing();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }
}
