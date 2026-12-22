/**
 * 50-Client Realtime WebSocket Fan-Out & Reconnect Replay Load Test
 * Evaluates Brief M3 requirement:
 * "50 clients on your live link, every ball to every client within 1 s; reconnect replay"
 *
 * Usage:
 *   npm run test:load                                   (spins up an ephemeral local server)
 *   TARGET_URL=https://your-app.onrender.com ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run test:load
 */
import http from 'node:http';
import WebSocket from 'ws';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { initializeDatabase } from '../../src/db/index.js';
import { MatchWebSocketHub } from '../../src/ws/hub.js';
import { InMemoryPubSub } from '../../src/ws/pubsub.js';

const CLIENT_COUNT = Number(process.env.CLIENTS ?? 50);
const MATCH_ID = process.env.MATCH_ID ?? 'demo';

async function run() {
  let cleanup: (() => Promise<void>) | null = null;
  let baseUrl = process.env.TARGET_URL?.replace(/\/+$/, '') ?? '';
  let adminToken = '';

  if (!baseUrl) {
    const config = loadConfig({
      NODE_ENV: 'test',
      DATABASE_URL: 'sqlite::memory:',
      SIMULATOR_ENABLED: 'false',
      AI_PROVIDER: 'none',
      ADMIN_EMAIL: 'load-admin@test.live',
      ADMIN_PASSWORD: 'LoadAdminPassword123',
    });
    const db = await initializeDatabase(config);
    const pubsub = new InMemoryPubSub();
    let hub: MatchWebSocketHub | null = null;
    const { app, matches } = createApp({
      db,
      config,
      pubsub,
      getWsCount: () => hub?.getConnectedCount() ?? 0,
    });
    const server = http.createServer(app);
    hub = new MatchWebSocketHub(server, pubsub, matches);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Seed 5 initial balls so replay test has data
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'load-admin@test.live', password: 'LoadAdminPassword123' }),
    });
    adminToken = ((await loginRes.json()) as { token: string }).token;
    for (let i = 0; i < 5; i++) {
      await fetch(`${baseUrl}/api/matches/${MATCH_ID}/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ outcome: 'random' }),
      });
    }

    cleanup = async () => {
      await hub?.close();
      await pubsub.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await db.close();
    };
  } else if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: process.env.ADMIN_EMAIL,
        password: process.env.ADMIN_PASSWORD,
      }),
    });
    adminToken = ((await loginRes.json()) as { token: string }).token;
  }

  const wsUrl = baseUrl.replace(/^http/, 'ws') + `/ws?matchId=${MATCH_ID}&since=0`;
  console.log(`[LoadTest] Connecting ${CLIENT_COUNT} concurrent WebSocket clients to ${wsUrl} ...`);

  const sockets: WebSocket[] = [];
  const receivedSeqs = new Map<number, number[]>();
  const latencies: number[] = [];
  let targetBallTime = 0;
  let targetSeq = 0;

  // Open 50 sockets in parallel and wait for replay_complete
  await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, idx) => {
      return new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(wsUrl);
        sockets.push(ws);
        receivedSeqs.set(idx, []);
        const timer = setTimeout(() => reject(new Error(`Client ${idx} timed out connecting`)), 10_000);

        ws.on('message', (raw) => {
          const msg = JSON.parse(String(raw)) as { type: string; seq?: number };
          if (msg.type === 'ball' && typeof msg.seq === 'number') {
            receivedSeqs.get(idx)!.push(msg.seq);
            if (targetSeq > 0 && msg.seq === targetSeq && targetBallTime > 0) {
              latencies.push(Date.now() - targetBallTime);
            }
          }
          if (msg.type === 'replay_complete') {
            clearTimeout(timer);
            resolve();
          }
        });
        ws.on('error', reject);
      });
    })
  );

  console.log(`[LoadTest] All ${CLIENT_COUNT} clients connected and synced.`);

  const lastSeqBefore = Math.max(...Array.from(receivedSeqs.values()).map((arr) => arr[arr.length - 1] ?? 0));
  targetSeq = lastSeqBefore + 1;
  targetBallTime = Date.now();

  const allGotTarget = Promise.all(
    sockets.map((ws, idx) => {
      return new Promise<void>((resolve, reject) => {
        if (receivedSeqs.get(idx)!.includes(targetSeq)) {
          resolve();
          return;
        }
        const timer = setTimeout(
          () => reject(new Error(`Client ${idx} did not receive seq #${targetSeq} within 5s`)),
          5000
        );
        const listener = (raw: WebSocket.RawData) => {
          const msg = JSON.parse(String(raw)) as { type: string; seq?: number };
          if (msg.type === 'ball' && msg.seq === targetSeq) {
            clearTimeout(timer);
            ws.off('message', listener);
            resolve();
          }
        };
        ws.on('message', listener);
      });
    })
  );

  if (adminToken) {
    await fetch(`${baseUrl}/api/matches/${MATCH_ID}/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ outcome: 'six' }),
    });
  } else {
    console.log(`[LoadTest] Waiting for live simulator to emit seq #${targetSeq} ...`);
  }

  await allGotTarget;

  latencies.sort((a, b) => a - b);
  const p50 = latencies[Math.floor(latencies.length * 0.5)] ?? 0;
  const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? 0;
  const max = latencies[latencies.length - 1] ?? 0;

  // Verify reconnect replay on 1 dropped client (since = targetSeq - 3)
  const replayFrom = Math.max(0, targetSeq - 3);
  const expectedReplayCount = targetSeq - replayFrom;
  const replayed: number[] = [];

  await new Promise<void>((resolve, reject) => {
    const ws = new WebSocket(baseUrl.replace(/^http/, 'ws') + `/ws?matchId=${MATCH_ID}&since=${replayFrom}`);
    const timer = setTimeout(() => reject(new Error('Reconnect replay timed out')), 5000);
    ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw)) as { type: string; seq?: number };
      if (msg.type === 'ball' && typeof msg.seq === 'number') replayed.push(msg.seq);
      if (msg.type === 'replay_complete') {
        clearTimeout(timer);
        ws.close();
        resolve();
      }
    });
  });

  const ordered = replayed.every((seq, i) => i === 0 || seq > replayed[i - 1]);
  const replayPass = ordered && replayed.length === expectedReplayCount;

  console.log('--- LOAD TEST RESULTS ---');
  console.log(`Clients:        ${CLIENT_COUNT}/${CLIENT_COUNT} received seq #${targetSeq}`);
  console.log(`Fan-out p50:    ${p50} ms`);
  console.log(`Fan-out p95:    ${p95} ms`);
  console.log(`Fan-out max:    ${max} ms (requirement: < 1000 ms)`);
  console.log(`Reconnect test: ${replayPass ? 'PASS' : 'FAIL'} (replayed ${replayed.length}/${expectedReplayCount}, strictly ordered: ${ordered})`);

  for (const s of sockets) s.close();
  await cleanup?.();

  if (max >= 1000 || !replayPass) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error('[LoadTest FAILED]', err);
  process.exit(1);
});
