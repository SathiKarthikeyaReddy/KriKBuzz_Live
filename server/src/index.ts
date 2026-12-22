import http from 'node:http';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { initializeDatabase } from './db/index.js';
import { MatchWebSocketHub } from './ws/hub.js';
import { createPubSub } from './ws/pubsub.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = await initializeDatabase(config);
  const pubsub = await createPubSub(config.REDIS_URL);

  let hub: MatchWebSocketHub | null = null;
  const { app, matches, ai } = createApp({
    db,
    config,
    pubsub,
    getWsCount: () => hub?.getConnectedCount() ?? 0,
  });

  const server = http.createServer(app);
  hub = new MatchWebSocketHub(server, pubsub, matches);
  matches.setViewerCountProvider((matchId) => hub?.getConnectedCount(matchId) ?? 0);

  // Start always-live looping simulator for `demo` match (<= 3s/ball)
  let simulatorTimer: NodeJS.Timeout | null = null;
  if (config.SIMULATOR_ENABLED) {
    const intervalMs = Math.min(config.SIMULATOR_INTERVAL_MS, 3000);
    // Seed initial balls if demo or secondary match has zero balls so every match feels alive
    const demo = await matches.getMatch('demo');
    if (demo && demo.lastSeq === 0) {
      for (let i = 0; i < 4; i++) {
        await matches.simulateNextBall('demo', { autoLoop: true, skipCooldown: true });
      }
    }
    const secondary = await matches.getMatch('che-vs-kol');
    if (secondary && secondary.lastSeq === 0) {
      for (let i = 0; i < 6; i++) {
        await matches.simulateNextBall('che-vs-kol', { autoLoop: false, skipCooldown: true });
      }
    }
    simulatorTimer = setInterval(() => {
      void matches
        .simulateNextBall('demo', { autoLoop: true })
        .catch((err) => console.error('[Simulator error]', err));
    }, intervalMs);
    simulatorTimer.unref();
    console.log(`[Simulator] Running always-live match "demo" every ${intervalMs}ms.`);
  }

  server.listen(config.PORT, () => {
    console.log(
      `[Krikbuzz Live] Server listening on http://localhost:${config.PORT} | DB: ${db.dialect} | PubSub: ${pubsub.mode} | AI: ${ai.name} (${ai.model})`
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`\n[Krikbuzz Live] ${signal} received, shutting down gracefully...`);
    if (simulatorTimer) clearInterval(simulatorTimer);
    await hub?.close();
    await pubsub.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[Fatal startup error]', err);
  process.exit(1);
});
