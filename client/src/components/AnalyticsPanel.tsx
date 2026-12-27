import { useState } from 'react';
import type { MatchScorecard } from '../types';

interface AnalyticsPanelProps {
  scorecard: MatchScorecard;
}

export function AnalyticsPanel({ scorecard }: AnalyticsPanelProps) {
  const [hovered, setHovered] = useState<{ label: string; team: string; total: number; wickets: number } | null>(null);
  const inn1 = scorecard.innings[0];
  const inn2 = scorecard.innings[1];
  const active = scorecard.activeInnings;

  const oversCount = Math.max(
    scorecard.maxOvers,
    inn1?.overSummaries.length ?? 0,
    inn2?.overSummaries.length ?? 0
  );

  // Build cumulative run series for Worm chart
  const buildWorm = (overs: typeof inn1.overSummaries) => {
    let total = 0;
    return overs.map((o) => {
      total += o.runs;
      return { over: o.overNumber, total, wickets: o.wickets };
    });
  };

  const worm1 = inn1 ? buildWorm(inn1.overSummaries) : [];
  const worm2 = inn2 ? buildWorm(inn2.overSummaries) : [];
  const maxWormRuns = Math.max(
    20,
    ...worm1.map((p) => p.total),
    ...worm2.map((p) => p.total)
  );

  const toPolyline = (pts: Array<{ over: number; total: number }>) => {
    if (pts.length === 0) return '';
    return pts
      .map((p) => {
        const x = (p.over / Math.max(1, oversCount)) * 280 + 10;
        const y = 110 - (p.total / maxWormRuns) * 95;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const fourRuns = active.fours * 4;
  const sixRuns = active.sixes * 6;
  const extraRuns = active.extras.total;
  const runningRuns = Math.max(0, active.runs - fourRuns - sixRuns - extraRuns);
  const totalForPct = Math.max(1, active.runs);

  const ballsRemaining = Math.max(0, scorecard.maxOvers * 6 - active.legalBalls);
  const projAtCrr = Math.round(active.runs + (active.runRate * ballsRemaining) / 6);
  const projAt10 = Math.round(active.runs + (10 * ballsRemaining) / 6);
  const projAt12 = Math.round(active.runs + (12 * ballsRemaining) / 6);

  return (
    <div className="space-y-4">
      {/* Projected Score & Momentum */}
      {!active.completed && ballsRemaining > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Projected Score · {active.battingTeam}
            </h3>
            <span className="text-[10px] font-semibold text-emerald-300">
              {ballsRemaining} balls left
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-2.5">
              <div className="text-[10px] text-emerald-300">At CRR ({active.runRate.toFixed(1)})</div>
              <div className="mt-0.5 font-mono text-lg font-extrabold text-white tabular-nums">
                {projAtCrr}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="text-[10px] text-slate-400">At 10.0 RPO</div>
              <div className="mt-0.5 font-mono text-lg font-extrabold text-sky-300 tabular-nums">
                {projAt10}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="text-[10px] text-slate-400">At 12.0 RPO</div>
              <div className="mt-0.5 font-mono text-lg font-extrabold text-amber-300 tabular-nums">
                {projAt12}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Cumulative Run Worm */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Run Worm · Cumulative Score
          </h3>
          <div className="flex items-center gap-3 text-[10px] font-semibold">
            {inn1 && (
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                {inn1.battingTeam} ({inn1.runs})
              </span>
            )}
            {inn2 && (
              <span className="inline-flex items-center gap-1 text-sky-300">
                <span className="h-2 w-2 rounded-full bg-sky-400" />
                {inn2.battingTeam} ({inn2.runs})
              </span>
            )}
          </div>
        </div>

        {worm1.length === 0 && worm2.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            Worm chart will appear after the first over.
          </p>
        ) : (
          <svg viewBox="0 0 300 125" className="mt-3 w-full h-36 overflow-visible">
            {[0.25, 0.5, 0.75, 1].map((g) => (
              <line
                key={g}
                x1="10"
                y1={110 - g * 95}
                x2="290"
                y2={110 - g * 95}
                stroke="rgba(148,163,184,0.12)"
                strokeDasharray="3 3"
              />
            ))}
            {worm1.length > 0 && (
              <polyline
                fill="none"
                stroke="#34d399"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={`10,110 ${toPolyline(worm1)}`}
              />
            )}
            {worm2.length > 0 && (
              <polyline
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={`10,110 ${toPolyline(worm2)}`}
              />
            )}
            {/* Wicket dot markers & interactive hover points */}
            {worm1.map((p) => {
              const x = (p.over / Math.max(1, oversCount)) * 280 + 10;
              const y = 110 - (p.total / maxWormRuns) * 95;
              return (
                <circle
                  key={`w1-${p.over}`}
                  cx={x}
                  cy={y}
                  r={p.wickets > 0 ? 4 : 3.2}
                  fill={p.wickets > 0 ? '#f43f5e' : '#34d399'}
                  stroke="#0f172a"
                  strokeWidth="1.2"
                  className="cursor-pointer transition-transform hover:scale-125"
                  style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                  onMouseEnter={() =>
                    setHovered({ label: `Over ${p.over}`, team: inn1.battingTeam, total: p.total, wickets: p.wickets })
                  }
                  onMouseLeave={() => setHovered(null)}
                />
              );
            })}
            {worm2.map((p) => {
              const x = (p.over / Math.max(1, oversCount)) * 280 + 10;
              const y = 110 - (p.total / maxWormRuns) * 95;
              return (
                <circle
                  key={`w2-${p.over}`}
                  cx={x}
                  cy={y}
                  r={p.wickets > 0 ? 4 : 3.2}
                  fill={p.wickets > 0 ? '#f43f5e' : '#38bdf8'}
                  stroke="#0f172a"
                  strokeWidth="1.2"
                  className="cursor-pointer transition-transform hover:scale-125"
                  style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                  onMouseEnter={() =>
                    setHovered({ label: `Over ${p.over}`, team: inn2.battingTeam, total: p.total, wickets: p.wickets })
                  }
                  onMouseLeave={() => setHovered(null)}
                />
              );
            })}
          </svg>
        )}
        {hovered && (
          <div className="mt-1.5 flex items-center justify-center rounded-lg border border-slate-700/80 bg-slate-950/70 px-2.5 py-1 text-[11px] font-mono text-slate-200 tabular-nums">
            {hovered.team} · {hovered.label}: <strong className="ml-1 text-emerald-300">{hovered.total} runs</strong>
            {hovered.wickets > 0 && <span className="ml-1.5 text-rose-400">({hovered.wickets} W)</span>}
          </div>
        )}
      </section>

      {/* Scoring Distribution */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Scoring Breakdown · {active.battingTeam}
          </h3>
          <span className="font-mono text-xs font-bold text-slate-300 tabular-nums">
            {active.runs} runs
          </span>
        </div>

        <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="bg-emerald-400"
            style={{ width: `${(runningRuns / totalForPct) * 100}%` }}
            title={`1s/2s/3s: ${runningRuns}`}
          />
          <div
            className="bg-sky-400"
            style={{ width: `${(fourRuns / totalForPct) * 100}%` }}
            title={`4s: ${fourRuns}`}
          />
          <div
            className="bg-amber-400"
            style={{ width: `${(sixRuns / totalForPct) * 100}%` }}
            title={`6s: ${sixRuns}`}
          />
          <div
            className="bg-purple-400"
            style={{ width: `${(extraRuns / totalForPct) * 100}%` }}
            title={`Extras: ${extraRuns}`}
          />
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2">
            <div className="text-[10px] text-slate-400">1s / 2s / 3s</div>
            <div className="font-mono font-bold text-emerald-300 tabular-nums">{runningRuns}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2">
            <div className="text-[10px] text-slate-400">Fours ({active.fours})</div>
            <div className="font-mono font-bold text-sky-300 tabular-nums">{fourRuns}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2">
            <div className="text-[10px] text-slate-400">Sixes ({active.sixes})</div>
            <div className="font-mono font-bold text-amber-300 tabular-nums">{sixRuns}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2">
            <div className="text-[10px] text-slate-400">Extras</div>
            <div className="font-mono font-bold text-purple-300 tabular-nums">{extraRuns}</div>
          </div>
        </div>
      </section>
    </div>
  );
}
