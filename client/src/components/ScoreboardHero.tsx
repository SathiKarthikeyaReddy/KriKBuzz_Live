import { useState } from 'react';
import { Flame, MapPin, Trophy } from 'lucide-react';
import type { Ball, Match, MatchScorecard } from '../types';

interface ScoreboardHeroProps {
  match: Match;
  scorecard: MatchScorecard;
  latestBall: Ball | null;
}

function chipClass(chip: string): string {
  const lower = chip.toLowerCase();
  if (lower === 'w') return 'bg-rose-500 text-white border-rose-400 shadow-sm shadow-rose-950/60';
  if (lower === '6') return 'bg-amber-400 text-slate-950 border-amber-300 shadow-sm shadow-amber-950/60';
  if (lower === '4') return 'bg-sky-400 text-slate-950 border-sky-300 shadow-sm shadow-sky-950/60';
  if (lower.includes('wd') || lower.includes('nb'))
    return 'bg-purple-500/20 text-purple-200 border-purple-400/40';
  if (lower === '0') return 'bg-slate-800 text-slate-400 border-slate-700';
  return 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40';
}

function computeWinProbability(scorecard: MatchScorecard): {
  battingPct: number;
  bowlingPct: number;
} {
  const active = scorecard.activeInnings;
  if (scorecard.status === 'completed' && scorecard.resultText) {
    const batWon = scorecard.resultText.startsWith(active.battingTeamName);
    return batWon ? { battingPct: 100, bowlingPct: 0 } : { battingPct: 0, bowlingPct: 100 };
  }

  if (scorecard.currentInnings === 2 && scorecard.target !== null) {
    const runsNeeded = Math.max(0, scorecard.target - active.runs);
    const ballsLeft = Math.max(1, scorecard.maxOvers * 6 - active.legalBalls);
    const rrr = (runsNeeded / ballsLeft) * 6;
    const crr = active.runRate || 7;
    const wicketPenalty = active.wickets * 4.5;
    let pct = 50 + (crr - rrr) * 5 - wicketPenalty + 8;
    pct = Math.max(5, Math.min(95, Math.round(pct)));
    return { battingPct: pct, bowlingPct: 100 - pct };
  }

  // Innings 1: compare current run rate vs par T20/short-format rate (~9.0) and wickets lost
  const crr = active.runRate || 8.5;
  let pct = 50 + (crr - 9.0) * 3.5 - active.wickets * 3.5;
  pct = Math.max(15, Math.min(85, Math.round(pct)));
  return { battingPct: pct, bowlingPct: 100 - pct };
}

const REACTIONS = ['🔥', '6️⃣', '👏', '😱', '🏏'] as const;

export function ScoreboardHero({ match, scorecard, latestBall }: ScoreboardHeroProps) {
  const [reactionCounts, setReactionCounts] = useState<Record<string, number>>({
    '🔥': 14,
    '6️⃣': 9,
    '👏': 12,
    '😱': 5,
    '🏏': 8,
  });
  const [lastReacted, setLastReacted] = useState<string | null>(null);

  const active = scorecard.activeInnings;
  const inn1 = scorecard.innings[0];
  const striker = active.batters.find((b) => b.isStriker);
  const nonStriker = active.batters.find((b) => b.isNonStriker);
  const bowler = active.bowlers.find((b) => b.isCurrent);

  const battingTeamObj = match.teamA.code === active.battingTeam ? match.teamA : match.teamB;
  const bowlingTeamObj = match.teamA.code === active.bowlingTeam ? match.teamA : match.teamB;
  const winProb = computeWinProbability(scorecard);

  const legalInCurrentOver = active.legalBalls % 6;
  const remainingSlots = active.completed ? 0 : Math.max(0, 6 - legalInCurrentOver);

  const flashClass = latestBall?.isWicket
    ? 'animate-flash-wicket'
    : latestBall?.runsOffBat === 6
      ? 'animate-flash-six'
      : latestBall?.runsOffBat === 4
        ? 'animate-flash-four'
        : '';

  const eventBanner = latestBall?.isWicket
    ? { label: 'WICKET!', tone: 'bg-rose-500 text-white' }
    : latestBall?.runsOffBat === 6
      ? { label: 'MAXIMUM 6!', tone: 'bg-amber-400 text-slate-950' }
      : latestBall?.runsOffBat === 4
        ? { label: 'FOUR!', tone: 'bg-sky-400 text-slate-950' }
        : null;

  const handleReact = (emoji: string) => {
    setReactionCounts((prev) => ({ ...prev, [emoji]: (prev[emoji] ?? 0) + 1 }));
    setLastReacted(emoji);
    window.setTimeout(() => setLastReacted((cur) => (cur === emoji ? null : cur)), 500);
  };

  return (
    <section
      key={latestBall ? `${latestBall.matchId}-${latestBall.seq}` : 'init'}
      aria-label="Live scoreboard"
      className={`card-3d relative overflow-hidden rounded-2xl border border-slate-800/90 bg-gradient-to-br from-[#0F172A]/95 via-[#0B1220]/95 to-[#081512]/95 p-4 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-5 ${flashClass}`}
    >
      {/* Top metadata row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex items-center gap-2 min-w-0">
          <span className="rounded bg-slate-800/90 px-2 py-0.5 font-semibold uppercase tracking-wide text-slate-300">
            {match.format}
          </span>
          <span className="inline-flex items-center gap-1 truncate">
            <MapPin className="h-3 w-3 shrink-0 text-slate-500" aria-hidden="true" />
            <span className="truncate">{match.venue}</span>
          </span>
        </div>
        <div className="flex items-center gap-2">
          {eventBanner && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider ${eventBanner.tone}`}
            >
              <Flame className="h-3 w-3" aria-hidden="true" />
              {eventBanner.label}
            </span>
          )}
          <span className="rounded bg-slate-900/90 px-2 py-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
            Toss: {match.tossWinner} ({match.tossDecision})
          </span>
        </div>
      </div>

      {/* Main score display with team crest badges */}
      <div className="mt-3.5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/15 font-mono text-sm font-black text-white shadow-lg"
            style={{
              background: `linear-gradient(135deg, ${battingTeamObj.color}33, ${battingTeamObj.color}11)`,
              borderColor: `${battingTeamObj.color}55`,
            }}
            aria-hidden="true"
          >
            {active.battingTeam}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                {active.battingTeamName}
              </span>
              <span className="text-xs text-slate-500">
                Innings {active.innings}/2
              </span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-2.5" aria-live="polite" aria-atomic="true">
              <span className="font-mono text-4xl font-extrabold tracking-tight text-white tabular-nums sm:text-5xl">
                {active.runs}/{active.wickets}
              </span>
              <span className="font-mono text-base font-semibold text-slate-300 tabular-nums sm:text-lg">
                ({active.overs} / {scorecard.maxOvers} ov)
              </span>
            </div>
            {scorecard.currentInnings === 2 && inn1 && (
              <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                {inn1.battingTeam} {inn1.runs}/{inn1.wickets} ({inn1.overs}) · Target{' '}
                <span className="font-semibold text-slate-200">{scorecard.target}</span>
              </p>
            )}
          </div>
        </div>

        {/* Rates & Chase box */}
        <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
          <div className="flex items-center gap-2">
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-center">
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                CRR
              </div>
              <div className="font-mono text-sm font-bold text-emerald-400 tabular-nums">
                {active.runRate.toFixed(2)}
              </div>
            </div>
            {scorecard.requiredRunRate !== null && scorecard.requiredRuns !== null && scorecard.status !== 'completed' && (
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-center">
                <div className="text-[10px] font-medium uppercase tracking-wider text-amber-300/80">
                  RRR
                </div>
                <div className="font-mono text-sm font-bold text-amber-300 tabular-nums">
                  {scorecard.requiredRunRate.toFixed(2)}
                </div>
              </div>
            )}
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-center">
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                P&apos;ship
              </div>
              <div className="font-mono text-sm font-bold text-slate-200 tabular-nums">
                {scorecard.currentPartnership.runs}
                <span className="text-xs font-normal text-slate-400">
                  ({scorecard.currentPartnership.balls})
                </span>
              </div>
            </div>
          </div>

          {scorecard.resultText ? (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-300">
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
              {scorecard.resultText}
            </div>
          ) : scorecard.currentInnings === 2 && scorecard.requiredRuns !== null && scorecard.requiredBalls !== null ? (
            <p className="text-xs font-semibold text-amber-300 tabular-nums">
              Need {scorecard.requiredRuns} runs in {scorecard.requiredBalls} balls
            </p>
          ) : scorecard.status === 'innings_break' ? (
            <p className="text-xs font-semibold text-sky-300">
              Innings break · Target {scorecard.target}
            </p>
          ) : null}
        </div>
      </div>

      {/* Live Win Probability Bar */}
      <div className="mt-3.5">
        <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
          <span className="text-emerald-300 tabular-nums">
            {active.battingTeam} {winProb.battingPct}%
          </span>
          <span className="text-slate-500">Win Probability</span>
          <span className="text-sky-300 tabular-nums">
            {bowlingTeamObj.code} {winProb.bowlingPct}%
          </span>
        </div>
        <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all duration-500"
            style={{ width: `${winProb.battingPct}%` }}
          />
          <div
            className="bg-gradient-to-r from-sky-400 to-sky-500 transition-all duration-500"
            style={{ width: `${winProb.bowlingPct}%` }}
          />
        </div>
      </div>

      {/* Striker / Non-striker / Bowler spotlight */}
      <div className="mt-3.5 grid grid-cols-1 gap-2 border-t border-slate-800/80 pt-3 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/20 bg-slate-900/80 px-3 py-2 text-xs">
          <div className="min-w-0">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-emerald-400">
              On Strike
            </span>
            <span className="truncate font-semibold text-white">
              {striker ? `${striker.name}*` : active.striker ?? '—'}
            </span>
          </div>
          <span className="ml-2 font-mono text-sm font-bold text-emerald-300 tabular-nums">
            {striker ? `${striker.runs} (${striker.balls})` : '0 (0)'}
          </span>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs">
          <div className="min-w-0">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-500">
              Non-Striker
            </span>
            <span className="truncate font-medium text-slate-300">
              {nonStriker ? nonStriker.name : active.nonStriker ?? '—'}
            </span>
          </div>
          <span className="ml-2 font-mono text-sm font-semibold text-slate-300 tabular-nums">
            {nonStriker ? `${nonStriker.runs} (${nonStriker.balls})` : '0 (0)'}
          </span>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs">
          <div className="min-w-0">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-sky-400">
              Bowling
            </span>
            <span className="truncate font-medium text-sky-200">
              {bowler ? bowler.name : active.currentBowler ?? '—'}
            </span>
          </div>
          <span className="ml-2 font-mono text-sm font-semibold text-slate-200 tabular-nums">
            {bowler ? `${bowler.wickets}-${bowler.runsConceded} (${bowler.overs})` : '0-0 (0.0)'}
          </span>
        </div>
      </div>

      {/* 6-slot This Over + Crowd Reactions */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            This over
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {active.currentOverBalls.map((chip, idx) => (
              <span
                key={`${idx}-${chip}`}
                className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 font-mono text-[11px] font-bold ${chipClass(chip)}`}
              >
                {chip.toUpperCase()}
              </span>
            ))}
            {Array.from({ length: remainingSlots }).map((_, idx) => (
              <span
                key={`empty-${idx}`}
                aria-hidden="true"
                className="inline-flex h-6 w-6 rounded-full border border-dashed border-slate-700/80 bg-slate-950/40"
              />
            ))}
          </div>
        </div>

        {/* One-tap Crowd Reactions */}
        <div className="flex items-center gap-1" role="group" aria-label="Crowd reactions">
          {REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => handleReact(emoji)}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition active:scale-95 ${
                lastReacted === emoji
                  ? 'border-emerald-400 bg-emerald-500/20 text-white scale-105'
                  : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700'
              }`}
            >
              <span>{emoji}</span>
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                {reactionCounts[emoji]}
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
