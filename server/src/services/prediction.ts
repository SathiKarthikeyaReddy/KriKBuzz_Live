import crypto from 'node:crypto';
import { scorePrediction } from '../cricket/engine.js';
import type { DatabaseAdapter } from '../db/adapter.js';
import type {
  Ball,
  LeaderboardEntry,
  Match,
  Prediction,
  PredictionBucket,
} from '../types.js';

export class PredictionError extends Error {
  constructor(
    public statusCode: number,
    message: string
  ) {
    super(message);
    this.name = 'PredictionError';
  }
}

interface PredictionRow {
  id: string;
  match_id: string;
  cycle: number;
  user_id: string;
  user_name: string;
  innings: 1 | 2;
  over_number: number;
  bucket: PredictionBucket;
  actual_runs: number | null;
  actual_bucket: PredictionBucket | null;
  points_awarded: number | null;
  scored: number;
  created_at: string;
}

function toPrediction(r: PredictionRow): Prediction {
  return {
    id: r.id,
    matchId: r.match_id,
    cycle: r.cycle,
    userId: r.user_id,
    userName: r.user_name,
    innings: r.innings,
    overNumber: r.over_number,
    bucket: r.bucket,
    actualRuns: r.actual_runs,
    actualBucket: r.actual_bucket,
    pointsAwarded: r.points_awarded,
    scored: Boolean(r.scored),
    createdAt: r.created_at,
  };
}

export class PredictionService {
  constructor(private db: DatabaseAdapter) {}

  async createPrediction(
    match: Match,
    user: { sub: string; name: string },
    innings: 1 | 2,
    over: number,
    bucket: PredictionBucket
  ): Promise<Prediction> {
    if (match.status === 'completed') {
      throw new PredictionError(409, 'Match is completed; predictions are closed.');
    }
    if (innings < 1 || innings > 2) {
      throw new PredictionError(400, 'innings must be 1 or 2.');
    }
    if (!Number.isInteger(over) || over < 1 || over > match.maxOvers) {
      throw new PredictionError(400, `over must be an integer between 1 and ${match.maxOvers}.`);
    }
    if (innings < match.currentInnings) {
      throw new PredictionError(409, `Innings ${innings} is already finished; predictions are locked.`);
    }

    // Lock check: once ANY ball in (cycle, innings, over) has been bowled, predictions are locked
    const started = await this.db.query<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM balls
       WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over_number = $4`,
      [match.id, match.currentCycle, innings, over]
    );
    if (Number(started.rows[0]?.cnt ?? 0) > 0) {
      throw new PredictionError(
        409,
        `Over ${over} (Innings ${innings}) has already started. Predictions are locked before the over begins.`
      );
    }

    // Uniqueness check (also enforced by DB UNIQUE constraint)
    const dup = await this.db.query<{ id: string }>(
      `SELECT id FROM predictions
       WHERE match_id = $1 AND cycle = $2 AND user_id = $3 AND innings = $4 AND over_number = $5`,
      [match.id, match.currentCycle, user.sub, innings, over]
    );
    if (dup.rowCount > 0) {
      throw new PredictionError(
        409,
        `You have already submitted a prediction for Innings ${innings}, Over ${over}.`
      );
    }

    const id = `pred-${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();

    try {
      await this.db.execute(
        `INSERT INTO predictions (
          id, match_id, cycle, user_id, user_name, innings, over_number, bucket, scored, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,0,$9)`,
        [id, match.id, match.currentCycle, user.sub, user.name, innings, over, bucket, createdAt]
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('unique') || msg.toLowerCase().includes('duplicate')) {
        throw new PredictionError(
          409,
          `You have already submitted a prediction for Innings ${innings}, Over ${over}.`
        );
      }
      throw err;
    }

    return {
      id,
      matchId: match.id,
      cycle: match.currentCycle,
      userId: user.sub,
      userName: user.name,
      innings,
      overNumber: over,
      bucket,
      actualRuns: null,
      actualBucket: null,
      pointsAwarded: null,
      scored: false,
      createdAt,
    };
  }

  async scoreCompletedOver(
    matchId: string,
    cycle: number,
    innings: 1 | 2,
    overNumber: number,
    cycleBalls: Ball[]
  ): Promise<{ scoredCount: number; actualRuns: number; actualBucket: PredictionBucket }> {
    const overBalls = cycleBalls.filter(
      (b) => b.innings === innings && b.overNumber === overNumber
    );
    const actualRuns = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);

    const unscored = await this.db.query<PredictionRow>(
      `SELECT * FROM predictions
       WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over_number = $4 AND scored = 0`,
      [matchId, cycle, innings, overNumber]
    );

    const defaultScore = scorePrediction('0-5', actualRuns);
    let scoredCount = 0;

    for (const row of unscored.rows) {
      const { actualBucket, points } = scorePrediction(row.bucket, actualRuns);
      await this.db.execute(
        `UPDATE predictions
         SET actual_runs = $1, actual_bucket = $2, points_awarded = $3, scored = 1
         WHERE id = $4`,
        [actualRuns, actualBucket, points, row.id]
      );
      scoredCount += 1;
    }

    return {
      scoredCount,
      actualRuns,
      actualBucket: defaultScore.actualBucket,
    };
  }

  async getUserPredictions(matchId: string, userId: string): Promise<Prediction[]> {
    const res = await this.db.query<PredictionRow>(
      `SELECT * FROM predictions
       WHERE match_id = $1 AND user_id = $2
       ORDER BY created_at DESC
       LIMIT 50`,
      [matchId, userId]
    );
    return res.rows.map(toPrediction);
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const res = await this.db.query<{
      user_id: string;
      user_name: string;
      points: number;
      predictions: number;
      exact_hits: number;
      adjacent_hits: number;
    }>(
      `SELECT
         user_id,
         MAX(user_name) AS user_name,
         COALESCE(SUM(CASE WHEN scored = 1 THEN points_awarded ELSE 0 END), 0) AS points,
         COUNT(*) AS predictions,
         COALESCE(SUM(CASE WHEN scored = 1 AND points_awarded = 10 THEN 1 ELSE 0 END), 0) AS exact_hits,
         COALESCE(SUM(CASE WHEN scored = 1 AND points_awarded = 3 THEN 1 ELSE 0 END), 0) AS adjacent_hits
       FROM predictions
       WHERE match_id = $1
       GROUP BY user_id
       ORDER BY points DESC, exact_hits DESC, adjacent_hits DESC, predictions ASC`,
      [matchId]
    );

    return res.rows.map((r, idx) => ({
      rank: idx + 1,
      userId: r.user_id,
      userName: r.user_name,
      points: Number(r.points),
      predictions: Number(r.predictions),
      exactHits: Number(r.exact_hits),
      adjacentHits: Number(r.adjacent_hits),
    }));
  }
}
