import crypto from 'node:crypto';
import { buildTemplateCommentary, generateAiCommentary } from '../ai/commentary.js';
import type { AiProvider } from '../ai/provider.js';
import { generateInningsSummary } from '../ai/summary.js';
import { computeMatchScorecard } from '../cricket/engine.js';
import { generateNextDelivery, type ForcedOutcome } from '../cricket/simulator.js';
import type { DatabaseAdapter } from '../db/adapter.js';
import type {
  Ball,
  DismissalType,
  ExtraType,
  InningsSummary,
  Match,
  MatchScorecard,
  MatchTeam,
  WsServerMessage,
} from '../types.js';
import type { PredictionService } from './prediction.js';
import type { PushNotificationService } from './push.js';

interface MatchRow {
  id: string;
  title: string;
  short_title: string;
  venue: string;
  format: string;
  status: Match['status'];
  max_overs: number;
  team_a_json: string;
  team_b_json: string;
  toss_winner: string;
  toss_decision: 'bat' | 'bowl';
  current_cycle: number;
  current_innings: 1 | 2;
  target: number | null;
  last_seq: number;
  result_text: string | null;
  created_at: string;
  updated_at: string;
}

interface BallRow {
  id: string;
  match_id: string;
  cycle: number;
  seq: number;
  innings: 1 | 2;
  over_number: number;
  ball_in_over: number;
  display_over: string;
  batting_team: string;
  bowling_team: string;
  batter: string;
  non_striker: string;
  bowler: string;
  runs_off_bat: number;
  extras: number;
  extra_type: ExtraType;
  total_runs: number;
  is_legal: number;
  is_wicket: number;
  dismissal_type: DismissalType;
  dismissed_batter: string | null;
  commentary: string;
  commentary_source: 'ai' | 'template';
  timestamp: string;
}

function toMatch(r: MatchRow): Match {
  return {
    id: r.id,
    title: r.title,
    shortTitle: r.short_title,
    venue: r.venue,
    format: r.format,
    status: r.status,
    maxOvers: Number(r.max_overs),
    teamA: JSON.parse(r.team_a_json) as MatchTeam,
    teamB: JSON.parse(r.team_b_json) as MatchTeam,
    tossWinner: r.toss_winner,
    tossDecision: r.toss_decision,
    currentCycle: Number(r.current_cycle),
    currentInnings: Number(r.current_innings) === 2 ? 2 : 1,
    target: r.target === null ? null : Number(r.target),
    lastSeq: Number(r.last_seq),
    resultText: r.result_text,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function toBall(r: BallRow): Ball {
  return {
    id: r.id,
    matchId: r.match_id,
    cycle: Number(r.cycle),
    seq: Number(r.seq),
    innings: Number(r.innings) === 2 ? 2 : 1,
    overNumber: Number(r.over_number),
    ballInOver: Number(r.ball_in_over),
    displayOver: r.display_over,
    battingTeam: r.batting_team,
    bowlingTeam: r.bowling_team,
    batter: r.batter,
    nonStriker: r.non_striker,
    bowler: r.bowler,
    runsOffBat: Number(r.runs_off_bat),
    extras: Number(r.extras),
    extraType: r.extra_type,
    totalRuns: Number(r.total_runs),
    isLegal: Boolean(r.is_legal),
    isWicket: Boolean(r.is_wicket),
    dismissalType: r.dismissal_type,
    dismissedBatter: r.dismissed_batter,
    commentary: r.commentary,
    commentarySource: r.commentary_source,
    timestamp: r.timestamp,
  };
}

export type BroadcastFn = (matchId: string, msg: WsServerMessage) => Promise<void>;

export class MatchService {
  private broadcaster: BroadcastFn = async () => undefined;
  private getViewerCount: (matchId: string) => number = () => 1;
  private simulateLocks = new Map<string, Promise<unknown>>();
  private cooldownUntil = new Map<string, number>();

  constructor(
    private db: DatabaseAdapter,
    private ai: AiProvider,
    private predictions: PredictionService,
    private push: PushNotificationService
  ) {}

  setBroadcaster(fn: BroadcastFn): void {
    this.broadcaster = fn;
  }

  setViewerCountProvider(fn: (matchId: string) => number): void {
    this.getViewerCount = fn;
  }

  async listMatches(): Promise<Array<Match & { scorecard: MatchScorecard }>> {
    const res = await this.db.query<MatchRow>('SELECT * FROM matches ORDER BY CASE WHEN id = \'demo\' THEN 0 ELSE 1 END, id ASC');
    const results: Array<Match & { scorecard: MatchScorecard }> = [];
    for (const row of res.rows) {
      const match = toMatch(row);
      const cycleBalls = await this.getCycleBalls(match.id, match.currentCycle);
      results.push({ ...match, scorecard: computeMatchScorecard(match, cycleBalls) });
    }
    return results;
  }

  async getMatch(matchId: string): Promise<Match | null> {
    const res = await this.db.query<MatchRow>('SELECT * FROM matches WHERE id = $1', [matchId]);
    return res.rowCount > 0 ? toMatch(res.rows[0]) : null;
  }

  async getCycleBalls(matchId: string, cycle: number): Promise<Ball[]> {
    const res = await this.db.query<BallRow>(
      'SELECT * FROM balls WHERE match_id = $1 AND cycle = $2 ORDER BY seq ASC',
      [matchId, cycle]
    );
    return res.rows.map(toBall);
  }

  async getBallsSince(matchId: string, sinceSeq = 0, limit = 500): Promise<Ball[]> {
    const safeSince = Math.max(0, Math.floor(sinceSeq));
    const safeLimit = Math.min(Math.max(limit, 1), 2000);
    // When fresh client requests since=0, return the MOST RECENT deliveries (in ascending order)
    // so long-running always-live matches never starve new visitors with ancient Cycle 1 rows.
    if (safeSince === 0) {
      const res = await this.db.query<BallRow>(
        `SELECT * FROM (
           SELECT * FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT $2
         ) sub ORDER BY seq ASC`,
        [matchId, safeLimit]
      );
      return res.rows.map(toBall);
    }
    const res = await this.db.query<BallRow>(
      'SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC LIMIT $3',
      [matchId, safeSince, safeLimit]
    );
    return res.rows.map(toBall);
  }

  async getScorecard(matchId: string): Promise<MatchScorecard | null> {
    const match = await this.getMatch(matchId);
    if (!match) return null;
    const cycleBalls = await this.getCycleBalls(match.id, match.currentCycle);
    return computeMatchScorecard(match, cycleBalls);
  }

  async getInningsSummaries(matchId: string): Promise<InningsSummary[]> {
    const match = await this.getMatch(matchId);
    if (!match) return [];
    const res = await this.db.query<{
      id: string;
      match_id: string;
      cycle: number;
      innings: 1 | 2;
      batting_team: string;
      summary: string;
      highlights_json: string;
      source: 'ai' | 'template';
      created_at: string;
    }>(
      `SELECT * FROM innings_summaries
       WHERE match_id = $1 AND cycle = $2
       ORDER BY innings ASC`,
      [matchId, match.currentCycle]
    );
    return res.rows.map((r) => ({
      id: r.id,
      matchId: r.match_id,
      cycle: Number(r.cycle),
      innings: Number(r.innings) === 2 ? 2 : 1,
      battingTeam: r.batting_team,
      summary: r.summary,
      highlights: JSON.parse(r.highlights_json) as string[],
      source: r.source,
      createdAt: r.created_at,
    }));
  }

  private async saveAndBroadcastInningsSummary(
    match: Match,
    scorecard: MatchScorecard,
    inningsNumber: 1 | 2
  ): Promise<void> {
    const inn = scorecard.innings.find((i) => i.innings === inningsNumber);
    if (!inn) return;

    const existing = await this.db.query<{ id: string }>(
      `SELECT id FROM innings_summaries WHERE match_id = $1 AND cycle = $2 AND innings = $3`,
      [match.id, match.currentCycle, inningsNumber]
    );
    if (existing.rowCount > 0) return;

    const generated = await generateInningsSummary(this.ai, inn);
    const summary: InningsSummary = {
      id: `sum-${crypto.randomUUID()}`,
      matchId: match.id,
      cycle: match.currentCycle,
      innings: inningsNumber,
      battingTeam: inn.battingTeam,
      summary: generated.summary,
      highlights: generated.highlights,
      source: generated.source,
      createdAt: new Date().toISOString(),
    };

    try {
      await this.db.execute(
        `INSERT INTO innings_summaries (id, match_id, cycle, innings, batting_team, summary, highlights_json, source, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          summary.id,
          summary.matchId,
          summary.cycle,
          summary.innings,
          summary.battingTeam,
          summary.summary,
          JSON.stringify(summary.highlights),
          summary.source,
          summary.createdAt,
        ]
      );
      await this.broadcaster(match.id, {
        type: 'innings_summary',
        matchId: match.id,
        summary,
      });
    } catch {
      // Ignore duplicate summary race
    }
  }

  private async startNextCycle(match: Match): Promise<Match> {
    const nextCycle = match.currentCycle + 1;
    const now = new Date().toISOString();
    // Retain the last 3 cycles to keep free-tier SQLite/Postgres storage bounded forever
    // while keeping `last_seq` strictly monotonic across cycles.
    const pruneBeforeCycle = Math.max(0, nextCycle - 3);
    await this.db.withTransaction(async (tx) => {
      if (pruneBeforeCycle > 0) {
        await tx.execute('DELETE FROM balls WHERE match_id = $1 AND cycle < $2', [
          match.id,
          pruneBeforeCycle,
        ]);
        await tx.execute('DELETE FROM innings_summaries WHERE match_id = $1 AND cycle < $2', [
          match.id,
          pruneBeforeCycle,
        ]);
      }
      await tx.execute(
        `UPDATE matches
         SET status = 'live', current_cycle = $1, current_innings = 1, target = NULL, result_text = NULL, updated_at = $2
         WHERE id = $3`,
        [nextCycle, now, match.id]
      );
    });
    const updated: Match = {
      ...match,
      status: 'live',
      currentCycle: nextCycle,
      currentInnings: 1,
      target: null,
      resultText: null,
      updatedAt: now,
    };
    const emptyScorecard = computeMatchScorecard(updated, []);
    await this.broadcaster(match.id, {
      type: 'match_status',
      matchId: match.id,
      status: 'live',
      cycle: nextCycle,
      resultText: null,
      scorecard: emptyScorecard,
    });
    return updated;
  }

  /**
   * Serializes delivery generation per match so sequence numbers remain strictly contiguous
   * and concurrent simulate calls never race.
   */
  async simulateNextBall(
    matchId: string,
    options: { outcome?: ForcedOutcome; autoLoop?: boolean; skipCooldown?: boolean } = {}
  ): Promise<{ ball: Ball; scorecard: MatchScorecard } | { status: 'cooldown' | 'completed'; match: Match; scorecard: MatchScorecard }> {
    const previous = this.simulateLocks.get(matchId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.simulateLocks.set(matchId, previous.then(() => current));

    await previous;
    try {
      return await this.simulateNextBallInternal(matchId, options);
    } finally {
      release();
    }
  }

  private async simulateNextBallInternal(
    matchId: string,
    options: { outcome?: ForcedOutcome; autoLoop?: boolean; skipCooldown?: boolean }
  ): Promise<{ ball: Ball; scorecard: MatchScorecard } | { status: 'cooldown' | 'completed'; match: Match; scorecard: MatchScorecard }> {
    let match = await this.getMatch(matchId);
    if (!match) {
      throw new Error(`Match "${matchId}" not found`);
    }

    // Handle brief innings break or post-match celebration pause for auto-looping demo
    if (options.autoLoop && !options.skipCooldown) {
      const waitUntil = this.cooldownUntil.get(matchId) ?? 0;
      if (Date.now() < waitUntil) {
        const cb = await this.getCycleBalls(match.id, match.currentCycle);
        return { status: 'cooldown', match, scorecard: computeMatchScorecard(match, cb) };
      }
    }

    if (match.status === 'completed') {
      if (options.autoLoop) {
        match = await this.startNextCycle(match);
      } else {
        const cb = await this.getCycleBalls(match.id, match.currentCycle);
        return { status: 'completed', match, scorecard: computeMatchScorecard(match, cb) };
      }
    }

    if (match.status === 'innings_break') {
      const now = new Date().toISOString();
      await this.db.execute(
        `UPDATE matches SET status = 'live', current_innings = 2, updated_at = $1 WHERE id = $2`,
        [now, match.id]
      );
      match = { ...match, status: 'live', currentInnings: 2, updatedAt: now };
    }

    const cycleBalls = await this.getCycleBalls(match.id, match.currentCycle);
    const delivery = generateNextDelivery(match, cycleBalls, options.outcome);

    if (!delivery) {
      // Transition cleanly if somehow already at innings end
      if (match.currentInnings === 1) {
        const sc = computeMatchScorecard(match, cycleBalls);
        const target = sc.innings[0].runs + 1;
        const now = new Date().toISOString();
        await this.db.execute(
          `UPDATE matches SET status = 'live', current_innings = 2, target = $1, updated_at = $2 WHERE id = $3`,
          [target, now, match.id]
        );
        match = { ...match, status: 'live', currentInnings: 2, target, updatedAt: now };
        return this.simulateNextBallInternal(matchId, { ...options, skipCooldown: true });
      }
      if (options.autoLoop) {
        match = await this.startNextCycle(match);
        return this.simulateNextBallInternal(matchId, { ...options, skipCooldown: true });
      }
      const sc = computeMatchScorecard(match, cycleBalls);
      return { status: 'completed', match, scorecard: sc };
    }

    const seq = match.lastSeq + 1;
    const now = new Date().toISOString();

    const ball: Ball = {
      id: `ball-${match.id}-${seq}`,
      matchId: match.id,
      cycle: match.currentCycle,
      seq,
      ...delivery,
      commentary: '',
      commentarySource: 'template',
      timestamp: now,
    };
    ball.commentary = buildTemplateCommentary(ball);

    // Atomic persistence of ball + match.last_seq
    const activeMatchId = match.id;
    await this.db.withTransaction(async (tx) => {
      await tx.execute(
        `INSERT INTO balls (
          id, match_id, cycle, seq, innings, over_number, ball_in_over, display_over,
          batting_team, bowling_team, batter, non_striker, bowler,
          runs_off_bat, extras, extra_type, total_runs, is_legal, is_wicket,
          dismissal_type, dismissed_batter, commentary, commentary_source, timestamp
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,
        [
          ball.id,
          ball.matchId,
          ball.cycle,
          ball.seq,
          ball.innings,
          ball.overNumber,
          ball.ballInOver,
          ball.displayOver,
          ball.battingTeam,
          ball.bowlingTeam,
          ball.batter,
          ball.nonStriker,
          ball.bowler,
          ball.runsOffBat,
          ball.extras,
          ball.extraType,
          ball.totalRuns,
          ball.isLegal ? 1 : 0,
          ball.isWicket ? 1 : 0,
          ball.dismissalType,
          ball.dismissedBatter,
          ball.commentary,
          ball.commentarySource,
          ball.timestamp,
        ]
      );
      await tx.execute('UPDATE matches SET last_seq = $1, updated_at = $2 WHERE id = $3', [
        seq,
        now,
        activeMatchId,
      ]);
    });

    match = { ...match, lastSeq: seq, updatedAt: now };
    const updatedBalls = [...cycleBalls, ball];
    let scorecard = computeMatchScorecard(match, updatedBalls);
    const activeInn = scorecard.innings.find((i) => i.innings === ball.innings)!;

    // Score predictions automatically if this over just ended OR innings ended early
    const overJustFinished =
      (ball.isLegal && ball.ballInOver === 6) || activeInn.completed;
    let scoredOverResult: Awaited<ReturnType<PredictionService['scoreCompletedOver']>> | null = null;
    if (overJustFinished) {
      scoredOverResult = await this.predictions.scoreCompletedOver(
        match.id,
        match.currentCycle,
        ball.innings,
        ball.overNumber,
        updatedBalls
      );
    }

    // Handle innings transition / match completion
    let finishedInnings: 1 | 2 | null = null;
    if (ball.innings === 1 && activeInn.completed) {
      const target = activeInn.runs + 1;
      finishedInnings = 1;
      await this.db.execute(
        `UPDATE matches SET status = 'innings_break', target = $1, updated_at = $2 WHERE id = $3`,
        [target, now, match.id]
      );
      match = { ...match, status: 'innings_break', target };
      scorecard = computeMatchScorecard(match, updatedBalls);
      if (options.autoLoop) {
        this.cooldownUntil.set(match.id, Date.now() + 6000);
      }
    } else if (ball.innings === 2 && activeInn.completed) {
      finishedInnings = 2;
      const inn1 = scorecard.innings[0];
      let resultText: string;
      if (activeInn.runs >= (match.target ?? inn1.runs + 1)) {
        const wktsLeft = 10 - activeInn.wickets;
        resultText = `${activeInn.battingTeamName} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
      } else if (activeInn.runs === inn1.runs) {
        resultText = 'Match tied!';
      } else {
        const margin = inn1.runs - activeInn.runs;
        resultText = `${inn1.battingTeamName} won by ${margin} run${margin === 1 ? '' : 's'}`;
      }
      await this.db.execute(
        `UPDATE matches SET status = 'completed', result_text = $1, updated_at = $2 WHERE id = $3`,
        [resultText, now, match.id]
      );
      match = { ...match, status: 'completed', resultText };
      scorecard = computeMatchScorecard(match, updatedBalls);
      if (options.autoLoop) {
        this.cooldownUntil.set(match.id, Date.now() + 9000);
      }
    }

    // Broadcast the ball IMMEDIATELY (AI commentary NEVER blocks the live feed!)
    await this.broadcaster(match.id, {
      type: 'ball',
      matchId: match.id,
      seq: ball.seq,
      ball,
      scorecard,
      serverTime: Date.now(),
    });

    if (scoredOverResult && scoredOverResult.scoredCount > 0) {
      const leaderboard = await this.predictions.getLeaderboard(match.id);
      await this.broadcaster(match.id, {
        type: 'prediction_scored',
        matchId: match.id,
        innings: ball.innings,
        over: ball.overNumber,
        actualRuns: scoredOverResult.actualRuns,
        actualBucket: scoredOverResult.actualBucket,
        leaderboard,
      });
    }

    if (finishedInnings !== null) {
      await this.broadcaster(match.id, {
        type: 'match_status',
        matchId: match.id,
        status: match.status,
        cycle: match.currentCycle,
        resultText: match.resultText,
        scorecard,
      });
      // Fire-and-forget G2 innings summary generation
      void this.saveAndBroadcastInningsSummary(match, scorecard, finishedInnings);
    }

    // Fire-and-forget non-blocking AI commentary enrichment (M6a)
    // Conserve free-tier AI quota when zero live viewers are connected!
    if (this.ai.enabled && (!options.autoLoop || this.getViewerCount(match.id) > 0)) {
      void this.enrichCommentaryAsync(ball);
    }

    // Fire-and-forget wicket Web Push notification (Bonus)
    if (ball.isWicket) {
      void this.push.notifyWicket(
        match.id,
        ball,
        `${activeInn.runs}/${activeInn.wickets}`
      );
    }

    return { ball, scorecard };
  }

  private async enrichCommentaryAsync(ball: Ball): Promise<void> {
    try {
      const enriched = await generateAiCommentary(this.ai, ball);
      if (enriched.source === 'ai' && enriched.commentary !== ball.commentary) {
        await this.db.execute(
          `UPDATE balls SET commentary = $1, commentary_source = $2 WHERE id = $3`,
          [enriched.commentary, 'ai', ball.id]
        );
        await this.broadcaster(ball.matchId, {
          type: 'commentary',
          matchId: ball.matchId,
          seq: ball.seq,
          commentary: enriched.commentary,
          source: 'ai',
        });
      }
    } catch {
      // Non-blocking: template commentary is already live
    }
  }
}
