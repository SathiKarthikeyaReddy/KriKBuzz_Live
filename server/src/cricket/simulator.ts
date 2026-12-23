import type { Ball, DismissalType, ExtraType, Match } from '../types.js';
import { computeInningsScorecard, formatOvers, getInningsOrder } from './engine.js';

export interface SimulatedDeliveryInput {
  innings: 1 | 2;
  overNumber: number;
  ballInOver: number;
  displayOver: string;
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
}

export type ForcedOutcome =
  | 'dot'
  | 'single'
  | 'double'
  | 'triple'
  | 'four'
  | 'six'
  | 'wicket'
  | 'wide'
  | 'no_ball'
  | 'random';

const DISMISSAL_TYPES: Array<Exclude<DismissalType, null>> = [
  'caught',
  'bowled',
  'lbw',
  'caught',
  'caught',
  'stumped',
  'run_out',
];

function pickBowler(bowlers: string[], overNumber: number): string {
  // Rotate frontline bowlers (indices 7..10) + all-rounders (indices 4, 6), excluding wicketkeepers
  const pool = [
    bowlers[7] ?? bowlers[bowlers.length - 1],
    bowlers[8] ?? bowlers[Math.max(0, bowlers.length - 2)],
    bowlers[9] ?? bowlers[Math.max(0, bowlers.length - 3)],
    bowlers[4] ?? bowlers[0],
    bowlers[10] ?? bowlers[Math.max(0, bowlers.length - 4)],
    bowlers[6] ?? bowlers[3],
  ];
  return pool[(overNumber - 1) % pool.length];
}

function chooseOutcome(overNumber: number, maxOvers: number, force?: ForcedOutcome): ForcedOutcome {
  if (force && force !== 'random') return force;

  const isDeathOver = overNumber >= maxOvers - 1;
  const r = Math.random();

  // Realistic T20-style probability weights (slightly livelier for demo excitement)
  if (isDeathOver) {
    if (r < 0.16) return 'dot';
    if (r < 0.36) return 'single';
    if (r < 0.46) return 'double';
    if (r < 0.62) return 'four';
    if (r < 0.78) return 'six';
    if (r < 0.87) return 'wicket';
    if (r < 0.94) return 'wide';
    return 'no_ball';
  }

  if (r < 0.24) return 'dot';
  if (r < 0.52) return 'single';
  if (r < 0.62) return 'double';
  if (r < 0.76) return 'four';
  if (r < 0.86) return 'six';
  if (r < 0.92) return 'wicket';
  if (r < 0.97) return 'wide';
  return 'no_ball';
}

export function generateNextDelivery(
  match: Match,
  cycleBalls: Ball[],
  forcedOutcome?: ForcedOutcome
): SimulatedDeliveryInput | null {
  const { firstBat, firstBowl, secondBat, secondBowl } = getInningsOrder(match);
  const inningsNumber = match.currentInnings;
  const battingTeam = inningsNumber === 1 ? firstBat : secondBat;
  const bowlingTeam = inningsNumber === 1 ? firstBowl : secondBowl;

  const inningsState = computeInningsScorecard(
    inningsNumber,
    battingTeam,
    bowlingTeam,
    cycleBalls,
    match.maxOvers,
    inningsNumber === 2 ? match.target : null
  );

  if (inningsState.completed) {
    return null;
  }

  const overNumber = Math.floor(inningsState.legalBalls / 6) + 1;
  const currentLegalInOver = inningsState.legalBalls % 6;
  const batter = inningsState.striker ?? battingTeam.players[0];
  const nonStriker = inningsState.nonStriker ?? battingTeam.players[1];
  const bowler = pickBowler(bowlingTeam.players, overNumber);

  const outcome = chooseOutcome(overNumber, match.maxOvers, forcedOutcome);

  let runsOffBat = 0;
  let extras = 0;
  let extraType: ExtraType = null;
  let isLegal = true;
  let isWicket = false;
  let dismissalType: DismissalType = null;
  let dismissedBatter: string | null = null;

  switch (outcome) {
    case 'dot':
      runsOffBat = 0;
      break;
    case 'single':
      runsOffBat = 1;
      break;
    case 'double':
      runsOffBat = 2;
      break;
    case 'triple':
      runsOffBat = 3;
      break;
    case 'four':
      runsOffBat = 4;
      break;
    case 'six':
      runsOffBat = 6;
      break;
    case 'wide':
      extras = Math.random() < 0.15 ? 2 : 1;
      extraType = 'wide';
      isLegal = false;
      break;
    case 'no_ball':
      extras = 1;
      extraType = 'no_ball';
      isLegal = false;
      runsOffBat = Math.random() < 0.35 ? 4 : Math.random() < 0.2 ? 1 : 0;
      break;
    case 'wicket':
      isWicket = true;
      dismissalType = DISMISSAL_TYPES[Math.floor(Math.random() * DISMISSAL_TYPES.length)];
      dismissedBatter = dismissalType === 'run_out' && Math.random() < 0.3 ? nonStriker : batter;
      break;
  }

  const ballInOver = isLegal ? currentLegalInOver + 1 : currentLegalInOver;
  // Standard cricket ball notation: 6th legal ball of over N is (N-1).6 (e.g. 0.6, 1.6, 2.6)
  const displayOver = `${overNumber - 1}.${ballInOver}`;

  return {
    innings: inningsNumber,
    overNumber,
    ballInOver,
    displayOver,
    battingTeam: battingTeam.code,
    bowlingTeam: bowlingTeam.code,
    batter,
    nonStriker,
    bowler,
    runsOffBat,
    extras,
    extraType,
    totalRuns: runsOffBat + extras,
    isLegal,
    isWicket,
    dismissalType,
    dismissedBatter,
  };
}
