import type {
  AskResponse,
  Ball,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  Match,
  MatchScorecard,
  Prediction,
  PredictionBucket,
  User,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ?? '';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfter?: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const retryHeader = res.headers.get('Retry-After');
    throw new ApiError(
      res.status,
      (data as { error?: string }).error || `Request failed (${res.status})`,
      retryHeader ? Number(retryHeader) : undefined
    );
  }
  return data as T;
}

export const api = {
  health: () =>
    request<{ status: string; aiProvider: string; aiModel: string; pubsub: string; db: string }>(
      '/api/health'
    ),

  signup: (email: string, password: string, name: string) =>
    request<{ token: string; user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    }),

  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: (token: string) => request<{ user: User }>('/api/auth/me', {}, token),

  listMatches: () => request<{ matches: Match[] }>('/api/matches'),

  getMatch: (id: string) =>
    request<{ match: Match; scorecard: MatchScorecard; summaries: InningsSummary[] }>(
      `/api/matches/${encodeURIComponent(id)}`
    ),

  getBallsSince: (id: string, since = 0) =>
    request<{ balls: Ball[]; lastSeq: number }>(
      `/api/matches/${encodeURIComponent(id)}/balls?since=${since}`
    ),

  createPrediction: (
    id: string,
    payload: { innings: 1 | 2; over: number; bucket: PredictionBucket },
    token: string
  ) =>
    request<{ prediction: Prediction }>(
      `/api/matches/${encodeURIComponent(id)}/predictions`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  getMyPredictions: (id: string, token: string) =>
    request<{ predictions: Prediction[] }>(
      `/api/matches/${encodeURIComponent(id)}/predictions/me`,
      {},
      token
    ),

  getLeaderboard: (id: string) =>
    request<{ leaderboard: LeaderboardEntry[] }>(
      `/api/matches/${encodeURIComponent(id)}/leaderboard`
    ),

  getChat: (id: string) =>
    request<{ messages: ChatMessage[] }>(`/api/matches/${encodeURIComponent(id)}/chat`),

  postChat: (id: string, text: string, token: string) =>
    request<{ message: ChatMessage }>(
      `/api/matches/${encodeURIComponent(id)}/chat`,
      { method: 'POST', body: JSON.stringify({ text }) },
      token
    ),

  askMatch: (id: string, question: string) =>
    request<AskResponse>(`/api/matches/${encodeURIComponent(id)}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  simulate: (id: string, payload: { outcome?: string; count?: number }, token: string) =>
    request<{ ball: Ball | null; balls: Ball[]; scorecard: MatchScorecard }>(
      `/api/matches/${encodeURIComponent(id)}/simulate`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  getVapidKey: () => request<{ enabled: boolean; publicKey: string | null }>('/api/push/vapid-key'),

  subscribePush: (matchId: string, subscription: PushSubscriptionJSON, token?: string | null) =>
    request<{ subscribed: boolean }>(
      '/api/push/subscribe',
      { method: 'POST', body: JSON.stringify({ matchId, subscription }) },
      token
    ),
};
