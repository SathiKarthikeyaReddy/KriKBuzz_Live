import { describe, expect, it } from 'vitest';
import {
  computeInningsScorecard,
  formatOvers,
  getBucketForRuns,
  scorePrediction,
} from '../../src/cricket/engine.js';
import {
  buildAllowedNumberSet,
  extractNumbers,
  hasUngroundedNumbers,
} from '../../src/ai/provider.js';
import { SlidingWindowRateLimiter } from '../../src/services/chat.js';
import type { Ball, MatchTeam } from '../../src/types.js';

const teamA: MatchTeam = {
  code: 'AAA',
  name: 'Alpha',
  color: '#000',
  players: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11'],
};
const teamB: MatchTeam = {
  code: 'BBB',
  name: 'Beta',
  color: '#fff',
  players: ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10', 'B11'],
};

function makeBall(overrides: Partial<Ball>): Ball {
  return {
    id: `b-${overrides.seq ?? 1}`,
    matchId: 'm1',
    cycle: 1,
    seq: 1,
    innings: 1,
    overNumber: 1,
    ballInOver: 1,
    displayOver: '0.1',
    battingTeam: 'AAA',
    bowlingTeam: 'BBB',
    batter: 'A1',
    nonStriker: 'A2',
    bowler: 'B8',
    runsOffBat: 0,
    extras: 0,
    extraType: null,
    totalRuns: 0,
    isLegal: true,
    isWicket: false,
    dismissalType: null,
    dismissedBatter: null,
    commentary: 'dot',
    commentarySource: 'template',
    timestamp: new Date().toISOString(),
    ...overrides,
  };
}

describe('Cricket scoring engine', () => {
  it('formats legal-ball overs accurately', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(13)).toBe('2.1');
  });

  it('excludes wides and no-balls from legal ball count while counting their runs', () => {
    const balls: Ball[] = [
      makeBall({ seq: 1, runsOffBat: 4, totalRuns: 4, ballInOver: 1, displayOver: '0.1' }),
      makeBall({ seq: 2, extras: 1, extraType: 'wide', totalRuns: 1, isLegal: false, ballInOver: 1, displayOver: '0.1' }),
      makeBall({ seq: 3, runsOffBat: 4, extras: 1, extraType: 'no_ball', totalRuns: 5, isLegal: false, ballInOver: 1, displayOver: '0.1' }),
      makeBall({ seq: 4, runsOffBat: 6, totalRuns: 6, ballInOver: 2, displayOver: '0.2' }),
      makeBall({ seq: 5, isWicket: true, dismissalType: 'bowled', dismissedBatter: 'A1', ballInOver: 3, displayOver: '0.3' }),
    ];

    const sc = computeInningsScorecard(1, teamA, teamB, balls, 6, null);
    expect(sc.runs).toBe(16);
    expect(sc.wickets).toBe(1);
    expect(sc.legalBalls).toBe(3);
    expect(sc.overs).toBe('0.3');
    expect(sc.runRate).toBe(32);
    expect(sc.fours).toBe(2);
    expect(sc.sixes).toBe(1);
    expect(sc.extras.wides).toBe(1);
    expect(sc.extras.noBalls).toBe(1);
    expect(sc.batters.find((b) => b.name === 'A1')?.out).toBe(true);
    expect(sc.batters.find((b) => b.name === 'A1')?.balls).toBe(4); // wide excluded, no-ball included
    expect(sc.bowlers[0].wickets).toBe(1);
    expect(sc.bowlers[0].overs).toBe('0.3');
  });

  it('computes prediction buckets and scores correctly (10 exact, 3 adjacent, 0 opposite)', () => {
    expect(getBucketForRuns(0)).toBe('0-5');
    expect(getBucketForRuns(5)).toBe('0-5');
    expect(getBucketForRuns(6)).toBe('6-10');
    expect(getBucketForRuns(10)).toBe('6-10');
    expect(getBucketForRuns(11)).toBe('11+');
    expect(getBucketForRuns(24)).toBe('11+');

    expect(scorePrediction('0-5', 4)).toEqual({ actualBucket: '0-5', points: 10 });
    expect(scorePrediction('6-10', 4)).toEqual({ actualBucket: '0-5', points: 3 });
    expect(scorePrediction('11+', 4)).toEqual({ actualBucket: '0-5', points: 0 });
    expect(scorePrediction('6-10', 14)).toEqual({ actualBucket: '11+', points: 3 });
    expect(scorePrediction('0-5', 14)).toEqual({ actualBucket: '11+', points: 0 });
  });

  it('records fall-of-wickets using standard ball-by-ball notation (e.g. 0.6)', () => {
    const balls: Ball[] = [
      makeBall({ seq: 6, overNumber: 1, ballInOver: 6, displayOver: '0.6', isWicket: true, dismissalType: 'caught', dismissedBatter: 'A1' }),
    ];
    const sc = computeInningsScorecard(1, teamA, teamB, balls, 6, null);
    expect(sc.fallOfWickets[0]?.over).toBe('0.6');
  });
});

describe('AI numeric grounding guardrail', () => {
  it('detects hallucinated numbers absent from match facts', () => {
    const facts = { runs: 42, wickets: 2, batter: 'V. Kohli', strikeRate: 155.56 };
    const allowed = buildAllowedNumberSet(facts);

    expect(extractNumbers('V. Kohli has 42 runs at SR 155.56')).toEqual(['42', '155.56']);
    expect(hasUngroundedNumbers('V. Kohli has 42 runs at SR 155.56', allowed)).toBe(false);
    expect(hasUngroundedNumbers('V. Kohli has 87 runs with 12 fours', allowed)).toBe(true);
  });
});

describe('SlidingWindowRateLimiter (5 msgs / 10s)', () => {
  it('blocks the 6th message within 10s and allows again after window slides', () => {
    const limiter = new SlidingWindowRateLimiter(5, 10_000);
    const t0 = 1_000_000;

    for (let i = 0; i < 5; i++) {
      expect(limiter.check('u1', t0 + i * 100).allowed).toBe(true);
    }

    const sixth = limiter.check('u1', t0 + 1000);
    expect(sixth.allowed).toBe(false);
    expect(sixth.retryAfterSec).toBeGreaterThanOrEqual(1);

    // Different user is independent
    expect(limiter.check('u2', t0 + 1000).allowed).toBe(true);

    // After 10s window expires, u1 is allowed again
    expect(limiter.check('u1', t0 + 10_001).allowed).toBe(true);
  });
});
