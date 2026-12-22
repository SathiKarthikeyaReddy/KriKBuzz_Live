import crypto from 'node:crypto';
import webpush from 'web-push';
import type { AppConfig } from '../config.js';
import type { DatabaseAdapter } from '../db/adapter.js';
import type { Ball } from '../types.js';

export class PushNotificationService {
  readonly enabled: boolean;

  constructor(
    private db: DatabaseAdapter,
    private config: AppConfig
  ) {
    if (config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY) {
      webpush.setVapidDetails(
        config.VAPID_SUBJECT,
        config.VAPID_PUBLIC_KEY,
        config.VAPID_PRIVATE_KEY
      );
      this.enabled = true;
    } else {
      this.enabled = false;
    }
  }

  getPublicKey(): string | null {
    return this.enabled ? this.config.VAPID_PUBLIC_KEY : null;
  }

  async subscribe(
    matchId: string,
    userId: string | null,
    sub: { endpoint: string; keys: { p256dh: string; auth: string } }
  ): Promise<void> {
    const existing = await this.db.query<{ id: string }>(
      'SELECT id FROM push_subscriptions WHERE match_id = $1 AND endpoint = $2',
      [matchId, sub.endpoint]
    );
    const now = new Date().toISOString();
    if (existing.rowCount > 0) {
      await this.db.execute(
        'UPDATE push_subscriptions SET user_id = $1, p256dh = $2, auth = $3 WHERE id = $4',
        [userId, sub.keys.p256dh, sub.keys.auth, existing.rows[0].id]
      );
      return;
    }

    await this.db.execute(
      `INSERT INTO push_subscriptions (id, user_id, match_id, endpoint, p256dh, auth, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [`push-${crypto.randomUUID()}`, userId, matchId, sub.endpoint, sub.keys.p256dh, sub.keys.auth, now]
    );
  }

  async notifyWicket(matchId: string, ball: Ball, scoreText: string): Promise<void> {
    if (!this.enabled || !ball.isWicket) return;

    const subs = await this.db.query<{
      id: string;
      endpoint: string;
      p256dh: string;
      auth: string;
    }>('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE match_id = $1', [matchId]);

    if (subs.rowCount === 0) return;

    const payload = JSON.stringify({
      title: `WICKET! ${ball.battingTeam} ${scoreText}`,
      body: `${ball.dismissedBatter || ball.batter} out (${ball.dismissalType ?? 'out'}) off ${ball.bowler} at ${ball.displayOver}`,
      tag: `wicket-${matchId}-${ball.seq}`,
      url: `/?matchId=${encodeURIComponent(matchId)}`,
    });

    await Promise.allSettled(
      subs.rows.map(async (row) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: row.endpoint,
              keys: { p256dh: row.p256dh, auth: row.auth },
            },
            payload
          );
        } catch (err: unknown) {
          const status = (err as { statusCode?: number })?.statusCode;
          if (status === 404 || status === 410) {
            await this.db.execute('DELETE FROM push_subscriptions WHERE id = $1', [row.id]);
          }
        }
      })
    );
  }
}
