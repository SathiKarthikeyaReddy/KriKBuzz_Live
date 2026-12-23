import type {
  Ball,
  BatterStats,
  BowlerStats,
  FallOfWicket,
  InningsScorecard,
  Match,
  MatchScorecard,
  MatchTeam,
  OverSummary,
  PredictionBucket,
} from '../types.js';

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrent = legalBalls % 6;
  return `${completedOvers}.${ballsInCurrent}`;
}

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function getBucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(
  predicted: PredictionBucket,
  actualRuns: number
): { actualBucket: PredictionBucket; points: number } {
  const actualBucket = getBucketForRuns(actualRuns);
  if (predicted === actualBucket) {
    return { actualBucket, points: 10 };
  }
  const order: PredictionBucket[] = ['0-5', '6-10', '11+'];
  const dist = Math.abs(order.indexOf(predicted) - order.indexOf(actualBucket));
  return { actualBucket, points: dist === 1 ? 3 : 0 };
}

export function getInningsOrder(match: Match): {
  firstBat: MatchTeam;
  firstBowl: MatchTeam;
  secondBat: MatchTeam;
  secondBowl: MatchTeam;
} {
  const teamAWonToss = match.tossWinner === match.teamA.code;
  const teamABatsFirst =
    (teamAWonToss && match.tossDecision === 'bat') ||
    (!teamAWonToss && match.tossDecision === 'bowl');

  if (teamABatsFirst) {
    return {
      firstBat: match.teamA,
      firstBowl: match.teamB,
      secondBat: match.teamB,
      secondBowl: match.teamA,
    };
  }
  return {
    firstBat: match.teamB,
    firstBowl: match.teamA,
    secondBat: match.teamA,
    secondBowl: match.teamB,
  };
}

export function formatBallChip(ball: Ball): string {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') return ball.extras > 1 ? `${ball.extras}wd` : 'wd';
  if (ball.extraType === 'no_ball') return ball.runsOffBat > 0 ? `${ball.runsOffBat}+nb` : 'nb';
  if (ball.extraType === 'bye') return `${ball.extras}b`;
  if (ball.extraType === 'leg_bye') return `${ball.extras}lb`;
  return String(ball.runsOffBat);
}

export function computeInningsScorecard(
  inningsNumber: 1 | 2,
  battingTeam: MatchTeam,
  bowlingTeam: MatchTeam,
  balls: Ball[],
  maxOvers: number,
  target: number | null
): InningsScorecard {
  const inningsBalls = balls.filter((b) => b.innings === inningsNumber);

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;
  const extras = { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 };

  const battersMap = new Map<string, BatterStats>();
  const bowlersMap = new Map<string, BowlerStats>();
  const fallOfWickets: FallOfWicket[] = [];
  const oversMap = new Map<number, { runs: number; wickets: number; legalBalls: number; balls: string[]; runsOffBowler: number }>();

  const ensureBatter = (name: string): BatterStats => {
    let b = battersMap.get(name);
    if (!b) {
      b = {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        out: false,
        dismissal: null,
        isStriker: false,
        isNonStriker: false,
      };
      battersMap.set(name, b);
    }
    return b;
  };

  const ensureBowler = (name: string): BowlerStats => {
    let bw = bowlersMap.get(name);
    if (!bw) {
      bw = {
        name,
        legalBalls: 0,
        overs: '0.0',
        maidens: 0,
        runsConceded: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        noBalls: 0,
        isCurrent: false,
      };
      bowlersMap.set(name, bw);
    }
    return bw;
  };

  let lastStriker: string | null = battingTeam.players[0] ?? null;
  let lastNonStriker: string | null = battingTeam.players[1] ?? null;
  let lastBowler: string | null = null;

  for (const ball of inningsBalls) {
    runs += ball.totalRuns;
    extras.total += ball.extras;
    if (ball.extraType === 'wide') extras.wides += ball.extras;
    else if (ball.extraType === 'no_ball') extras.noBalls += ball.extras;
    else if (ball.extraType === 'bye') extras.byes += ball.extras;
    else if (ball.extraType === 'leg_bye') extras.legByes += ball.extras;

    if (ball.isLegal) {
      legalBalls += 1;
    }

    const batter = ensureBatter(ball.batter);
    ensureBatter(ball.nonStriker);

    // Wides do not count as balls faced by batter; no-balls count as balls faced
    if (ball.extraType !== 'wide') {
      batter.balls += 1;
    }
    batter.runs += ball.runsOffBat;
    if (ball.runsOffBat === 4) {
      batter.fours += 1;
      fours += 1;
    } else if (ball.runsOffBat === 6) {
      batter.sixes += 1;
      sixes += 1;
    }

    const bowler = ensureBowler(ball.bowler);
    // Byes and leg byes are not charged to the bowler
    const bowlerRuns =
      ball.extraType === 'bye' || ball.extraType === 'leg_bye' ? 0 : ball.totalRuns;
    bowler.runsConceded += bowlerRuns;
    if (ball.isLegal) bowler.legalBalls += 1;
    if (ball.extraType === 'wide') bowler.wides += ball.extras;
    if (ball.extraType === 'no_ball') bowler.noBalls += 1;

    let ov = oversMap.get(ball.overNumber);
    if (!ov) {
      ov = { runs: 0, wickets: 0, legalBalls: 0, balls: [], runsOffBowler: 0 };
      oversMap.set(ball.overNumber, ov);
    }
    ov.runs += ball.totalRuns;
    ov.runsOffBowler += bowlerRuns;
    if (ball.isLegal) ov.legalBalls += 1;
    ov.balls.push(formatBallChip(ball));

    if (ball.isWicket) {
      wickets += 1;
      ov.wickets += 1;
      const dismissedName = ball.dismissedBatter || ball.batter;
      const dismissed = ensureBatter(dismissedName);
      dismissed.out = true;
      dismissed.dismissal =
        ball.dismissalType === 'run_out'
          ? `run out`
          : ball.dismissalType === 'bowled'
            ? `b ${ball.bowler}`
            : ball.dismissalType === 'lbw'
              ? `lbw b ${ball.bowler}`
              : ball.dismissalType === 'stumped'
                ? `st b ${ball.bowler}`
                : ball.dismissalType === 'hit_wicket'
                  ? `hit wkt b ${ball.bowler}`
                  : `caught (b ${ball.bowler})`;

      if (ball.dismissalType !== 'run_out') {
        bowler.wickets += 1;
      }

      fallOfWickets.push({
        wicketNumber: wickets,
        score: runs,
        over: ball.displayOver,
        batter: dismissedName,
        dismissalType: ball.dismissalType,
        bowler: ball.bowler,
      });
    }

    lastStriker = ball.batter;
    lastNonStriker = ball.nonStriker;
    lastBowler = ball.bowler;

    // Check maidens on completed over
    if (ball.isLegal && ov.legalBalls === 6 && ov.runsOffBowler === 0) {
      bowler.maidens += 1;
    }
  }

  // Derive active striker/non-striker after the last ball
  if (inningsBalls.length > 0) {
    const lastBall = inningsBalls[inningsBalls.length - 1];
    let striker = lastBall.batter;
    let nonStriker = lastBall.nonStriker;

    // Rotate strike on odd running runs
    const runningRuns = lastBall.extraType === 'wide' ? lastBall.extras - 1 : lastBall.runsOffBat + (lastBall.extraType === 'bye' || lastBall.extraType === 'leg_bye' ? lastBall.extras : 0);
    if (!lastBall.isWicket && runningRuns % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    if (lastBall.isWicket) {
      const nextBatter = battingTeam.players.find(
        (p) => !battersMap.has(p) && p !== striker && p !== nonStriker
      );
      if (lastBall.dismissedBatter === nonStriker) {
        nonStriker = nextBatter ?? nonStriker;
      } else {
        striker = nextBatter ?? striker;
      }
      if (nextBatter) ensureBatter(nextBatter);
    }

    // End of over swaps ends
    const ov = oversMap.get(lastBall.overNumber);
    if (lastBall.isLegal && ov && ov.legalBalls === 6) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    lastStriker = striker;
    lastNonStriker = nonStriker;
  }

  const batters = Array.from(battersMap.values()).map((b) => ({
    ...b,
    strikeRate: b.balls > 0 ? round2((b.runs / b.balls) * 100) : 0,
    isStriker: !b.out && b.name === lastStriker,
    isNonStriker: !b.out && b.name === lastNonStriker,
  }));

  const targetReached = inningsNumber === 2 && target !== null && runs >= target;
  const completed = wickets >= 10 || legalBalls >= maxOvers * 6 || targetReached;

  const bowlers = Array.from(bowlersMap.values()).map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: bw.legalBalls > 0 ? round2((bw.runsConceded / bw.legalBalls) * 6) : 0,
    isCurrent: !completed && bw.name === lastBowler,
  }));

  const overSummaries: OverSummary[] = Array.from(oversMap.entries())
    .sort(([a], [b]) => a - b)
    .map(([overNumber, ov]) => ({
      overNumber,
      runs: ov.runs,
      wickets: ov.wickets,
      legalBalls: ov.legalBalls,
      completed: ov.legalBalls >= 6,
      bucket: getBucketForRuns(ov.runs),
      balls: ov.balls,
    }));

  const lastOverNumber = Math.floor(legalBalls / 6) + 1;
  const activeOver = oversMap.get(lastOverNumber);
  const currentOverBalls =
    inningsBalls.length === 0
      ? []
      : activeOver && activeOver.balls.length > 0
        ? activeOver.balls
        : overSummaries[overSummaries.length - 1]?.balls ?? [];

  return {
    innings: inningsNumber,
    battingTeam: battingTeam.code,
    battingTeamName: battingTeam.name,
    bowlingTeam: bowlingTeam.code,
    bowlingTeamName: bowlingTeam.name,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: legalBalls > 0 ? round2((runs / legalBalls) * 6) : 0,
    extras,
    fours,
    sixes,
    batters,
    bowlers,
    fallOfWickets,
    overSummaries,
    currentOverBalls,
    striker: lastStriker,
    nonStriker: lastNonStriker,
    currentBowler: lastBowler,
    completed,
  };
}

export function computeMatchScorecard(match: Match, cycleBalls: Ball[]): MatchScorecard {
  const { firstBat, firstBowl, secondBat, secondBowl } = getInningsOrder(match);
  const innings1 = computeInningsScorecard(1, firstBat, firstBowl, cycleBalls, match.maxOvers, null);
  const derivedTarget = innings1.completed ? innings1.runs + 1 : match.target;
  const innings2 = computeInningsScorecard(
    2,
    secondBat,
    secondBowl,
    cycleBalls,
    match.maxOvers,
    derivedTarget
  );

  const hasInnings2Balls = cycleBalls.some((b) => b.innings === 2);
  const currentInnings: 1 | 2 = match.currentInnings === 2 || hasInnings2Balls ? 2 : 1;
  const activeInnings = currentInnings === 2 ? innings2 : innings1;
  const inningsList = currentInnings === 2 || hasInnings2Balls ? [innings1, innings2] : [innings1];

  // Current partnership since last wicket
  const activeBalls = cycleBalls.filter((b) => b.innings === currentInnings);
  let partRuns = 0;
  let partBalls = 0;
  for (let i = activeBalls.length - 1; i >= 0; i--) {
    if (activeBalls[i].isWicket) break;
    partRuns += activeBalls[i].totalRuns;
    if (activeBalls[i].isLegal) partBalls += 1;
  }

  let requiredRuns: number | null = null;
  let requiredBalls: number | null = null;
  let requiredRunRate: number | null = null;
  if (currentInnings === 2 && derivedTarget !== null) {
    requiredRuns = Math.max(0, derivedTarget - innings2.runs);
    requiredBalls = Math.max(0, match.maxOvers * 6 - innings2.legalBalls);
    requiredRunRate = requiredBalls > 0 ? round2((requiredRuns / requiredBalls) * 6) : null;
  }

  // Determine the next predictable over (must not have started yet!)
  let nextPredictableOver: MatchScorecard['nextPredictableOver'] = null;
  if (match.status !== 'completed') {
    const startedOvers = new Set(
      cycleBalls.filter((b) => b.innings === currentInnings).map((b) => b.overNumber)
    );
    const candidateOver = Math.floor(activeInnings.legalBalls / 6) + (activeInnings.legalBalls % 6 === 0 && !startedOvers.has(Math.floor(activeInnings.legalBalls / 6) + 1) ? 1 : 2);
    if (!activeInnings.completed && candidateOver <= match.maxOvers && !startedOvers.has(candidateOver)) {
      nextPredictableOver = {
        innings: currentInnings,
        over: candidateOver,
        isOpen: true,
      };
    } else if (currentInnings === 1 && 1 <= match.maxOvers) {
      // Allow predicting innings 2 over 1 during innings break / end of innings 1
      const inn2Started = cycleBalls.some((b) => b.innings === 2 && b.overNumber === 1);
      if (!inn2Started) {
        nextPredictableOver = {
          innings: 2,
          over: 1,
          isOpen: true,
        };
      }
    }
  }

  return {
    matchId: match.id,
    cycle: match.currentCycle,
    status: match.status,
    currentInnings,
    maxOvers: match.maxOvers,
    target: derivedTarget,
    requiredRuns,
    requiredBalls,
    requiredRunRate,
    resultText: match.resultText,
    lastSeq: match.lastSeq,
    innings: inningsList,
    activeInnings,
    currentPartnership: { runs: partRuns, balls: partBalls },
    nextPredictableOver,
    updatedAt: match.updatedAt,
  };
}
