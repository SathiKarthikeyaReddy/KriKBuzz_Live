export type UserRole = 'fan' | 'admin';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface UserWithPassword extends User {
  passwordHash: string;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export type ExtraType = 'wide' | 'no_ball' | 'bye' | 'leg_bye' | null;

export type DismissalType =
  | 'bowled'
  | 'caught'
  | 'lbw'
  | 'run_out'
  | 'stumped'
  | 'hit_wicket'
  | null;

export interface MatchTeam {
  code: string;
  name: string;
  color: string;
  players: string[];
}

export interface Match {
  id: string;
  title: string;
  shortTitle: string;
  venue: string;
  format: string;
  status: 'live' | 'innings_break' | 'completed';
  maxOvers: number;
  teamA: MatchTeam;
  teamB: MatchTeam;
  tossWinner: string;
  tossDecision: 'bat' | 'bowl';
  currentCycle: number;
  currentInnings: 1 | 2;
  target: number | null;
  lastSeq: number;
  resultText: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Ball {
  id: string;
  matchId: string;
  cycle: number;
  seq: number;
  innings: 1 | 2;
  overNumber: number; // 1-indexed over (e.g., 1..maxOvers)
  ballInOver: number; // legal ball index within over (1..6) for legal balls; previous count for extras
  displayOver: string; // e.g., "2.4"
  battingTeam: string;
  bowlingTeam: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  dismissalType: DismissalType;
  dismissedBatter: string | null;
  commentary: string;
  commentarySource: 'ai' | 'template';
  timestamp: string;
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  dismissal: string | null;
  isStriker: boolean;
  isNonStriker: boolean;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
  isCurrent: boolean;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  over: string;
  batter: string;
  dismissalType: DismissalType;
  bowler: string;
}

export interface OverSummary {
  overNumber: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  completed: boolean;
  bucket: PredictionBucket;
  balls: string[];
}

export interface InningsScorecard {
  innings: 1 | 2;
  battingTeam: string;
  battingTeamName: string;
  bowlingTeam: string;
  bowlingTeamName: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  fours: number;
  sixes: number;
  batters: BatterStats[];
  bowlers: BowlerStats[];
  fallOfWickets: FallOfWicket[];
  overSummaries: OverSummary[];
  currentOverBalls: string[];
  striker: string | null;
  nonStriker: string | null;
  currentBowler: string | null;
  completed: boolean;
}

export interface MatchScorecard {
  matchId: string;
  cycle: number;
  status: Match['status'];
  currentInnings: 1 | 2;
  maxOvers: number;
  target: number | null;
  requiredRuns: number | null;
  requiredBalls: number | null;
  requiredRunRate: number | null;
  resultText: string | null;
  lastSeq: number;
  innings: InningsScorecard[];
  activeInnings: InningsScorecard;
  currentPartnership: {
    runs: number;
    balls: number;
  };
  nextPredictableOver: {
    innings: 1 | 2;
    over: number;
    isOpen: boolean;
  } | null;
  updatedAt: string;
}

export interface Prediction {
  id: string;
  matchId: string;
  cycle: number;
  userId: string;
  userName: string;
  innings: 1 | 2;
  overNumber: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  pointsAwarded: number | null;
  scored: boolean;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  userName: string;
  points: number;
  predictions: number;
  exactHits: number;
  adjacentHits: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  text: string;
  createdAt: string;
}

export interface InningsSummary {
  id: string;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  battingTeam: string;
  summary: string;
  highlights: string[];
  source: 'ai' | 'template';
  createdAt: string;
}

export interface PushSubscriptionRecord {
  id: string;
  userId: string | null;
  matchId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  createdAt: string;
}

export type WsServerMessage =
  | {
      type: 'connected';
      matchId: string;
      since: number;
      replaying: boolean;
    }
  | {
      type: 'replay_complete';
      matchId: string;
      lastSeq: number;
      replayedCount: number;
    }
  | {
      type: 'ball';
      matchId: string;
      seq: number;
      ball: Ball;
      scorecard: MatchScorecard;
      serverTime: number;
    }
  | {
      type: 'commentary';
      matchId: string;
      seq: number;
      commentary: string;
      source: 'ai' | 'template';
    }
  | {
      type: 'chat';
      matchId: string;
      message: ChatMessage;
    }
  | {
      type: 'prediction_scored';
      matchId: string;
      innings: 1 | 2;
      over: number;
      actualRuns: number;
      actualBucket: PredictionBucket;
      leaderboard: LeaderboardEntry[];
    }
  | {
      type: 'innings_summary';
      matchId: string;
      summary: InningsSummary;
    }
  | {
      type: 'match_status';
      matchId: string;
      status: Match['status'];
      cycle: number;
      resultText: string | null;
      scorecard: MatchScorecard;
    }
  | {
      type: 'pong';
      ts: number;
      serverTime: number;
    }
  | {
      type: 'error';
      message: string;
    };
