import type { Ball, Match, MatchScorecard } from '../types.js';
import { buildAllowedNumberSet, hasUngroundedNumbers, type AiProvider } from './provider.js';

export interface AskResult {
  answer: string;
  grounded: boolean;
  refused: boolean;
  sources: string[];
  provider: string;
}

const OUT_OF_SCOPE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(weather|rain|temperature|humidity|wind|forecast)\b/i, reason: 'weather conditions' },
  { pattern: /\b(pitch report|dew factor|grass cover|soil)\b/i, reason: 'pitch conditions' },
  { pattern: /\b(age|birthday|born|height|salary|net worth|auction|price|wife|family|contract|coach|owner)\b/i, reason: 'off-field player/team details' },
  { pattern: /\b(career|world cup|ipl history|all[- ]time|last year|previous season|head[- ]to[- ]head history|ranking|icc)\b/i, reason: 'historical or career statistics' },
  { pattern: /\b(who will win|predict who wins|win probability|odds|betting|guarantee)\b/i, reason: 'future outcome predictions' },
  { pattern: /\b(crowd|attendance|ticket|umpire name|referee|commentator name|tv channel|sponsor|prize money)\b/i, reason: 'broadcast or venue logistics' },
  { pattern: /\b(speed|km\/h|mph|swing|spin rate|distance|meter|metre|exit velocity|launch angle)\b/i, reason: 'ball-tracking telemetry' },
];

function buildFactSheet(match: Match, scorecard: MatchScorecard, cycleBalls: Ball[]) {
  const allBatters = scorecard.innings.flatMap((inn) =>
    inn.batters.map((b) => ({
      team: inn.battingTeam,
      innings: inn.innings,
      name: b.name,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      strikeRate: b.strikeRate,
      out: b.out,
      dismissal: b.dismissal,
    }))
  );

  const allBowlers = scorecard.innings.flatMap((inn) =>
    inn.bowlers.map((bw) => ({
      team: inn.bowlingTeam,
      innings: inn.innings,
      name: bw.name,
      overs: bw.overs,
      runsConceded: bw.runsConceded,
      wickets: bw.wickets,
      economy: bw.economy,
      wides: bw.wides,
      noBalls: bw.noBalls,
    }))
  );

  const topBatter = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] ?? null;
  const topBowler = [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)[0] ?? null;

  const recentBalls = cycleBalls.slice(-6).map((b) => ({
    over: b.displayOver,
    batter: b.batter,
    bowler: b.bowler,
    totalRuns: b.totalRuns,
    isWicket: b.isWicket,
    extraType: b.extraType,
  }));

  return {
    matchTitle: match.title,
    venue: match.venue,
    status: match.status,
    toss: `${match.tossWinner} chose to ${match.tossDecision}`,
    maxOvers: match.maxOvers,
    currentInnings: scorecard.currentInnings,
    target: scorecard.target,
    requiredRuns: scorecard.requiredRuns,
    requiredBalls: scorecard.requiredBalls,
    requiredRunRate: scorecard.requiredRunRate,
    resultText: scorecard.resultText,
    totalDeliveriesRecorded: cycleBalls.length,
    innings: scorecard.innings.map((inn) => ({
      innings: inn.innings,
      battingTeam: inn.battingTeam,
      battingTeamName: inn.battingTeamName,
      bowlingTeam: inn.bowlingTeam,
      runs: inn.runs,
      wickets: inn.wickets,
      overs: inn.overs,
      runRate: inn.runRate,
      fours: inn.fours,
      sixes: inn.sixes,
      extras: inn.extras,
      striker: inn.striker,
      nonStriker: inn.nonStriker,
      currentBowler: inn.currentBowler,
      overSummaries: inn.overSummaries.map((o) => ({
        over: o.overNumber,
        runs: o.runs,
        wickets: o.wickets,
        completed: o.completed,
      })),
      fallOfWickets: inn.fallOfWickets.map((f) => ({
        wicket: f.wicketNumber,
        score: f.score,
        over: f.over,
        batter: f.batter,
        bowler: f.bowler,
      })),
    })),
    topBatter,
    topBowler,
    batters: allBatters,
    bowlers: allBowlers,
    recentBalls,
  };
}

function answerDeterministically(
  question: string,
  facts: ReturnType<typeof buildFactSheet>
): { answer: string; sources: string[]; refused: boolean } {
  const q = question.toLowerCase();
  const active = facts.innings[facts.innings.length - 1];

  if (facts.totalDeliveriesRecorded === 0) {
    return {
      answer: 'No deliveries have been recorded in the current innings yet, so there are no match statistics to report.',
      sources: ['match_state'],
      refused: true,
    };
  }

  // Top scorer / most runs
  if (/(top|highest|most|leading).*(scorer|runs|batter|batsman)|who (has|scored).*(most|highest)/.test(q)) {
    if (!facts.topBatter) {
      return { answer: 'No batter statistics are recorded yet.', sources: ['batters'], refused: true };
    }
    const tied = facts.batters.filter((b) => b.runs === facts.topBatter!.runs && facts.topBatter!.runs > 0);
    if (tied.length > 1) {
      const names = tied.map((t) => `${t.name} (${t.runs} off ${t.balls} balls, ${t.team})`).join(' and ');
      return {
        answer: `Top scorers are tied: ${names}.`,
        sources: ['batters'],
        refused: false,
      };
    }
    const tb = facts.topBatter;
    return {
      answer: `${tb.name} (${tb.team}) is the top scorer with ${tb.runs} ${tb.runs === 1 ? 'run' : 'runs'} off ${tb.balls} ${tb.balls === 1 ? 'ball' : 'balls'} (${tb.fours} ${tb.fours === 1 ? 'four' : 'fours'}, ${tb.sixes} ${tb.sixes === 1 ? 'six' : 'sixes'}, SR ${tb.strikeRate}).`,
      sources: ['batters'],
      refused: false,
    };
  }

  // Top wicket taker / best bowler
  if (/(top|most|leading|best).*(wicket|bowler)|who (has|took).*(most|wicket)/.test(q)) {
    if (!facts.topBowler || facts.topBowler.wickets === 0) {
      return {
        answer: 'No wickets have fallen yet in the current match cycle.',
        sources: ['bowlers'],
        refused: false,
      };
    }
    const bw = facts.topBowler;
    return {
      answer: `${bw.name} (${bw.team}) is the leading wicket-taker with ${bw.wickets} wicket${bw.wickets === 1 ? '' : 's'} for ${bw.runsConceded} runs in ${bw.overs} overs (Econ ${bw.economy}).`,
      sources: ['bowlers'],
      refused: false,
    };
  }

  // Boundaries / fours / sixes
  if (/\b(six|sixes|four|fours|boundar)/.test(q)) {
    const total4 = facts.innings.reduce((s, i) => s + i.fours, 0);
    const total6 = facts.innings.reduce((s, i) => s + i.sixes, 0);
    return {
      answer: `In this match so far: ${total4} ${total4 === 1 ? 'four' : 'fours'} and ${total6} ${total6 === 1 ? 'six' : 'sixes'} across ${facts.innings.length} innings. ${active.battingTeam} currently has ${active.fours} ${active.fours === 1 ? 'four' : 'fours'} and ${active.sixes} ${active.sixes === 1 ? 'six' : 'sixes'}.`,
      sources: ['innings'],
      refused: false,
    };
  }

  // Extras
  if (/\b(extra|extras|wide|wides|no[- ]?ball)/.test(q)) {
    return {
      answer: `${active.battingTeam} has ${active.extras.total} extras in innings ${active.innings} (${active.extras.wides} wides, ${active.extras.noBalls} no-balls, ${active.extras.byes} byes, ${active.extras.legByes} leg byes).`,
      sources: ['innings.extras'],
      refused: false,
    };
  }

  // Run rate / required run rate / target
  if (/\b(run rate|crr|rrr|required|target|need)/.test(q)) {
    if (facts.target !== null && facts.requiredRuns !== null && facts.requiredBalls !== null) {
      return {
        answer: `${active.battingTeam} is at ${active.runs}/${active.wickets} in ${active.overs} overs (CRR ${active.runRate}). Target is ${facts.target}: ${facts.requiredRuns} runs needed off ${facts.requiredBalls} balls${facts.requiredRunRate !== null ? ` (RRR ${facts.requiredRunRate})` : ''}.`,
        sources: ['scorecard', 'innings'],
        refused: false,
      };
    }
    return {
      answer: `${active.battingTeam} is scoring at ${active.runRate} runs per over (${active.runs}/${active.wickets} in ${active.overs} overs). No target is set yet because innings 1 is still underway.`,
      sources: ['innings'],
      refused: false,
    };
  }

  // Fall of wickets
  if (/\b(fall of wicket|fow|last wicket|who got out|dismiss)/.test(q)) {
    const fow = active.fallOfWickets;
    if (fow.length === 0) {
      return { answer: `No wickets have fallen yet in innings ${active.innings}.`, sources: ['fallOfWickets'], refused: false };
    }
    const list = fow.map((f) => `${f.wicket}-${f.score} (${f.batter}, ${f.over} ov, b ${f.bowler})`).join('; ');
    return { answer: `Fall of wickets for ${active.battingTeam}: ${list}.`, sources: ['fallOfWickets'], refused: false };
  }

  // Current score / scoreboard / status
  if (/\b(score|status|how many runs|who is batting|striker|creases?|bowler|overs?)\b/.test(q)) {
    const base = `${active.battingTeam} ${active.runs}/${active.wickets} in ${active.overs} overs (CRR ${active.runRate}).`;
    const crease =
      active.striker && active.nonStriker
        ? ` At the crease: ${active.striker}* and ${active.nonStriker}.`
        : '';
    const chase =
      facts.target !== null && facts.requiredRuns !== null
        ? ` Target: ${facts.target} (${facts.requiredRuns} needed off ${facts.requiredBalls ?? 0} balls).`
        : '';
    return { answer: `${base}${crease}${chase}`, sources: ['scorecard'], refused: false };
  }

  // Specific player lookup
  const matchedBatter = facts.batters.find((b) =>
    q.includes(b.name.toLowerCase()) || q.includes(b.name.split('.').pop()!.trim().toLowerCase())
  );
  if (matchedBatter) {
    return {
      answer: `${matchedBatter.name} (${matchedBatter.team}): ${matchedBatter.runs} ${matchedBatter.runs === 1 ? 'run' : 'runs'} off ${matchedBatter.balls} ${matchedBatter.balls === 1 ? 'ball' : 'balls'} (${matchedBatter.fours} ${matchedBatter.fours === 1 ? 'four' : 'fours'}, ${matchedBatter.sixes} ${matchedBatter.sixes === 1 ? 'six' : 'sixes'}, SR ${matchedBatter.strikeRate})${matchedBatter.out ? `, ${matchedBatter.dismissal}` : ', not out'}.`,
      sources: ['batters'],
      refused: false,
    };
  }

  const matchedBowler = facts.bowlers.find((b) =>
    q.includes(b.name.toLowerCase()) || q.includes(b.name.split('.').pop()!.trim().toLowerCase())
  );
  if (matchedBowler) {
    return {
      answer: `${matchedBowler.name} (${matchedBowler.team}): ${matchedBowler.wickets}/${matchedBowler.runsConceded} in ${matchedBowler.overs} overs (Econ ${matchedBowler.economy}).`,
      sources: ['bowlers'],
      refused: false,
    };
  }

  return {
    answer: `I can only answer questions backed by the recorded match data (scores, run rates, batters, bowlers, wickets, overs, extras, boundaries). I don't have data to answer: "${question.trim().slice(0, 80)}".`,
    sources: [],
    refused: true,
  };
}

export async function askTheMatch(
  ai: AiProvider,
  match: Match,
  scorecard: MatchScorecard,
  cycleBalls: Ball[],
  question: string
): Promise<AskResult> {
  const cleanQuestion = question.trim();
  if (!cleanQuestion) {
    return {
      answer: 'Please ask a question about the current match.',
      grounded: true,
      refused: true,
      sources: [],
      provider: 'guardrail',
    };
  }

  // 1. Refuse out-of-scope questions immediately before touching the LLM
  for (const rule of OUT_OF_SCOPE_PATTERNS) {
    if (rule.pattern.test(cleanQuestion)) {
      return {
        answer: `I can't answer that because my stored match data does not include ${rule.reason}. Ask me about the live score, run rate, top scorer, bowlers, wickets, overs, extras, or boundaries instead.`,
        grounded: true,
        refused: true,
        sources: [],
        provider: 'guardrail',
      };
    }
  }

  const facts = buildFactSheet(match, scorecard, cycleBalls);
  const deterministic = answerDeterministically(cleanQuestion, facts);

  if (!ai.enabled) {
    return {
      answer: deterministic.answer,
      grounded: true,
      refused: deterministic.refused,
      sources: deterministic.sources,
      provider: 'deterministic',
    };
  }

  // 2. Ask configured LLM with strict JSON grounding + verify every number in output
  try {
    const res = await ai.complete({
      systemPrompt: [
        'You are the Krikbuzz Live Match Data Analyst.',
        'Answer the fan question using ONLY the exact facts in MATCH_DATA JSON.',
        'RULES:',
        '1. NEVER invent, estimate, or guess any statistic, number, player detail, or event not present in MATCH_DATA.',
        '2. If MATCH_DATA does not contain the answer, respond with: "REFUSE: I do not have that data in the stored match records."',
        '3. Keep the answer concise (1 to 3 sentences), factual, and natural.',
      ].join('\n'),
      userPrompt: `MATCH_DATA: ${JSON.stringify(facts)}\n\nQUESTION: ${cleanQuestion}`,
      maxTokens: 256,
      temperature: 0.1,
    });

    const raw = res.text.trim();
    if (/^REFUSE:/i.test(raw)) {
      return {
        answer: raw.replace(/^REFUSE:\s*/i, '').trim() || deterministic.answer,
        grounded: true,
        refused: true,
        sources: [],
        provider: res.provider,
      };
    }

    const allowedNumbers = buildAllowedNumberSet(facts);
    if (hasUngroundedNumbers(raw, allowedNumbers)) {
      // Hallucination caught by verifier — return verified deterministic answer!
      return {
        answer: deterministic.answer,
        grounded: true,
        refused: deterministic.refused,
        sources: deterministic.sources,
        provider: 'guardrail-fallback',
      };
    }

    return {
      answer: raw,
      grounded: true,
      refused: false,
      sources: ['match_data'],
      provider: res.provider,
    };
  } catch {
    return {
      answer: deterministic.answer,
      grounded: true,
      refused: deterministic.refused,
      sources: deterministic.sources,
      provider: 'deterministic-fallback',
    };
  }
}
