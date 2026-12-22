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
  if (lower === '6') return 'bg-amber-500 text-slate-950 border-amber-300 shadow-sm shadow-amber-950/60';
  if (lower === '4') return 'bg-sky-500 text-slate-950 border-sky-300 shadow-sm shadow-sky-950/60';
  if (lower.includes('wd') || lower.includes('nb'))
    return 'bg-purple-500/20 text-purple-200 border-purple-400/40';
  if (lower === '0') return 'bg-slate-800 text-slate-400 border-slate-700';
  return 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40';
}

export function ScoreboardHero({ match, scorecard, latestBall }: ScoreboardHeroProps) {
  const active = scorecard.activeInnings;
  const inn1 = scorecard.innings[0];
  const striker = active.batters.find((b) => b.isStriker);
  const nonStriker = active.batters.find((b) => b.isNonStriker);
  const bowler = active.bowlers.find((b) => b.isCurrent);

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

  return (
    <section
      key={latestBall ? `${latestBall.matchId}-${latestBall.seq}` : 'init'}
      aria-label="Live scoreboard"
      className={`relative overflow-hidden rounded-2xl border border-slate-800/90 bg-gradient-to-br from-[#0F172A] via-[#0B1220] to-[#081512] p-4 shadow-2xl shadow-black/40 sm:p-5 ${flashClass}`}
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
          <span className="font-mono text-[10px] text-slate-500 tabular-nums">
            seq #{scorecard.lastSeq}
          </span>
        </div>
      </div>

      {/* Main score display */}
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              {active.battingTeamName}
            </span>
            <span className="text-xs text-slate-500">
              Innings {active.innings}/{2}
            </span>
          </div>
          <div className="mt-1 flex items-baseline gap-2.5" aria-live="polite" aria-atomic="true">
            <span className="font-mono text-4xl font-extrabold tracking-tight text-white tabular-nums sm:text-5xl">
              {active.runs}/{active.wickets}
            </span>
            <span className="font-mono text-base font-semibold text-slate-300 tabular-nums sm:text-lg">
              ({active.overs} / {scorecard.maxOvers} ov)
            </span>
          </div>
          {scorecard.currentInnings === 2 && inn1 && (
            <p className="mt-1 text-xs text-slate-400 tabular-nums">
              {inn1.battingTeam} {inn1.runs}/{inn1.wickets} ({inn1.overs}) · Target{' '}
              <span className="font-semibold text-slate-200">{scorecard.target}</span>
            </p>
          )}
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

      {/* Striker / Non-striker / Bowler strip */}
      <div className="mt-4 grid grid-cols-1 gap-2 border-t border-slate-800/80 pt-3 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-lg bg-slate-900/70 px-3 py-1.5 text-xs">
          <span className="truncate font-semibold text-white">
            {striker ? `${striker.name}*` : active.striker ?? '—'}
          </span>
          <span className="ml-2 font-mono font-bold text-emerald-300 tabular-nums">
            {striker ? `${striker.runs} (${striker.balls})` : '0 (0)'}
          </span>
        </div>

        <div className="flex items-center justify-between rounded-lg bg-slate-900/70 px-3 py-1.5 text-xs">
          <span className="truncate font-medium text-slate-300">
            {nonStriker ? nonStriker.name : active.nonStriker ?? '—'}
          </span>
          <span className="ml-2 font-mono font-semibold text-slate-300 tabular-nums">
            {nonStriker ? `${nonStriker.runs} (${nonStriker.balls})` : '0 (0)'}
          </span>
        </div>

        <div className="flex items-center justify-between rounded-lg bg-slate-900/70 px-3 py-1.5 text-xs">
          <span className="truncate font-medium text-sky-300">
            {bowler ? bowler.name : active.currentBowler ?? '—'}
          </span>
          <span className="ml-2 font-mono font-semibold text-slate-200 tabular-nums">
            {bowler ? `${bowler.wickets}-${bowler.runsConceded} (${bowler.overs})` : '0-0 (0.0)'}
          </span>
        </div>
      </div>

      {/* This over chips */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          This over
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {active.currentOverBalls.length === 0 ? (
            <span className="text-xs text-slate-500">Waiting for first ball…</span>
          ) : (
            active.currentOverBalls.map((chip, idx) => (
              <span
                key={`${idx}-${chip}`}
                className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 font-mono text-[11px] font-bold ${chipClass(chip)}`}
              >
                {chip.toUpperCase()}
              </span>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
