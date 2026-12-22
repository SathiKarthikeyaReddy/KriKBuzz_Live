import http from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { initializeDatabase } from '../../src/db/index.js';
import type { DatabaseAdapter } from '../../src/db/adapter.js';
import { MatchWebSocketHub } from '../../src/ws/hub.js';
import { InMemoryPubSub } from '../../src/ws/pubsub.js';

function waitForWsMessages(
  url: string,
  predicate: (msgs: Array<Record<string, unknown>>) => boolean,
  timeoutMs = 4000
): Promise<{ ws: WebSocket; messages: Array<Record<string, unknown>> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: Array<Record<string, unknown>> = [];
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`WS timeout. Received ${messages.length} msgs: ${JSON.stringify(messages)}`));
    }, timeoutMs);

    ws.on('message', (data) => {
      messages.push(JSON.parse(String(data)) as Record<string, unknown>);
      if (predicate(messages)) {
        clearTimeout(timer);
        resolve({ ws, messages });
      }
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe('Krikbuzz Live API & WebSocket contract (M1–M6)', () => {
  let db: DatabaseAdapter;
  let pubsub: InMemoryPubSub;
  let server: http.Server;
  let hub: MatchWebSocketHub;
  let baseUrl: string;
  let wsBaseUrl: string;
  let fanToken: string;
  let adminToken: string;

  beforeAll(async () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      DATABASE_URL: 'sqlite::memory:',
      SIMULATOR_ENABLED: 'false',
      AI_PROVIDER: 'none',
      DEMO_MAX_OVERS: '4',
      JWT_SECRET: 'test-jwt-secret-key-123456',
      ADMIN_EMAIL: 'admin@test.live',
      ADMIN_PASSWORD: 'AdminPassword123',
      DEMO_FAN_EMAIL: 'fan@test.live',
      DEMO_FAN_PASSWORD: 'FanPassword123',
    });

    db = await initializeDatabase(config);
    pubsub = new InMemoryPubSub();
    const { app, matches } = createApp({
      db,
      config,
      pubsub,
      getWsCount: () => hub?.getConnectedCount() ?? 0,
    });

    server = http.createServer(app);
    hub = new MatchWebSocketHub(server, pubsub, matches);

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await hub?.close();
    await pubsub?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db?.close();
  });

  it('GET /api/health returns { status: "ok" }', async () => {
    const res = await request(baseUrl).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('M1: signup always assigns fan role, login returns token, simulate enforces admin role', async () => {
    const signup = await request(baseUrl)
      .post('/api/auth/signup')
      .send({ email: 'newfan@test.live', password: 'password123', name: 'New Fan', role: 'admin' });
    expect(signup.status).toBe(201);
    expect(signup.body.token).toBeTruthy();
    expect(signup.body.user.role).toBe('fan'); // Privilege escalation blocked!
    fanToken = signup.body.token;

    const adminLogin = await request(baseUrl)
      .post('/api/auth/login')
      .send({ email: 'admin@test.live', password: 'AdminPassword123' });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.role).toBe('admin');
    adminToken = adminLogin.body.token;

    // Unauthenticated simulate -> 401
    expect((await request(baseUrl).post('/api/matches/demo/simulate')).status).toBe(401);
    // Fan simulate -> 403
    const fanSim = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`);
    expect(fanSim.status).toBe(403);
  });

  it('M4: predictions lock once over starts, prevent duplicates, score at over end, update leaderboard', async () => {
    // Predict over 1 before any ball is bowled -> 201
    const p1 = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(p1.status).toBe(201);

    // Duplicate prediction -> 409
    const dup = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(dup.status).toBe(409);

    // Admin simulates 1st ball (4 runs) -> over 1 is now started and locked!
    const b1 = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'four' });
    expect(b1.status).toBe(201);
    expect(b1.body.ball.seq).toBe(1);

    // Another user tries to predict over 1 AFTER ball 1 -> 409 locked
    const fan2 = await request(baseUrl)
      .post('/api/auth/signup')
      .send({ email: 'latefan@test.live', password: 'password123', name: 'Late Fan' });
    const latePred = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan2.body.token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(latePred.status).toBe(409);

    // Complete over 1 with five singles (total = 4 + 5 = 9 runs -> bucket '6-10' -> EXACT 10 pts!)
    for (let i = 0; i < 5; i++) {
      const res = await request(baseUrl)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ outcome: 'single' });
      expect(res.status).toBe(201);
    }

    const lb = await request(baseUrl).get('/api/matches/demo/leaderboard');
    expect(lb.status).toBe(200);
    expect(lb.body.leaderboard[0].points).toBe(10);
    expect(lb.body.leaderboard[0].exactHits).toBe(1);
  });

  it('M2 & M3: GET /balls?since= and WS /ws?since= replay missed balls in order before live ones', async () => {
    const restReplay = await request(baseUrl).get('/api/matches/demo/balls?since=3');
    expect(restReplay.status).toBe(200);
    expect(restReplay.body.balls.map((b: { seq: number }) => b.seq)).toEqual([4, 5, 6]);

    // Connect WS with since=3 -> expect balls 4, 5, 6 in order, then replay_complete
    const { ws, messages } = await waitForWsMessages(
      `${wsBaseUrl}/ws?matchId=demo&since=3`,
      (msgs) => msgs.some((m) => m.type === 'replay_complete')
    );

    const replayedBalls = messages.filter((m) => m.type === 'ball');
    expect(replayedBalls.map((m) => m.seq)).toEqual([4, 5, 6]);

    // Now emit live ball #7 and confirm it arrives live on the same socket
    const livePromise = new Promise<Record<string, unknown>>((resolve) => {
      const handler = (raw: WebSocket.RawData) => {
        const parsed = JSON.parse(String(raw)) as Record<string, unknown>;
        if (parsed.type === 'ball' && parsed.seq === 7) {
          ws.off('message', handler);
          resolve(parsed);
        }
      };
      ws.on('message', handler);
    });

    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'six' });

    const liveMsg = await livePromise;
    expect(liveMsg.type).toBe('ball');
    expect(liveMsg.seq).toBe(7);
    ws.close();
  });

  it('M5: fan chat blocks abuse (422) and enforces rate limit (5 msgs / 10s -> 429)', async () => {
    // Abuse blocked with HTTP 422
    const abusive = await request(baseUrl)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'You are an absolute idiot and bastard' });
    expect(abusive.status).toBe(422);

    // Rate limit test on a fresh user (remember abusive check consumed 1 slot? Use fresh user to test exact 5 allowed / 6th 429)
    const cleanUser = await request(baseUrl)
      .post('/api/auth/signup')
      .send({ email: 'chatter@test.live', password: 'password123', name: 'Clean Chatter' });
    const t = cleanUser.body.token as string;

    for (let i = 1; i <= 5; i++) {
      const ok = await request(baseUrl)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${t}`)
        .send({ text: `What a great shot #${i}!` });
      expect(ok.status).toBe(201);
    }

    const sixth = await request(baseUrl)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${t}`)
      .send({ text: 'One too many!' });
    expect(sixth.status).toBe(429);
  });

  it('M6: Ask the match returns grounded stats and refuses out-of-scope questions', async () => {
    const top = await request(baseUrl)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is the top scorer?' });
    expect(top.status).toBe(200);
    expect(typeof top.body.answer).toBe('string');
    expect(top.body.grounded).toBe(true);
    expect(top.body.refused).toBe(false);

    const outOfScope = await request(baseUrl)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the weather forecast tomorrow and the auction price?' });
    expect(outOfScope.status).toBe(200);
    expect(outOfScope.body.refused).toBe(true);
  });
});
