import { useState } from 'react';
import type { MatchScorecard } from '../types';

interface ScorecardTableProps {
  scorecard: MatchScorecard;
}

export function ScorecardTable({ scorecard }: ScorecardTableProps) {
  const [selectedInnings, setSelectedInnings] = useState<1 | 2>(scorecard.currentInnings);
  const inn =
    scorecard.innings.find((i) => i.innings === selectedInnings) ?? scorecard.activeInnings;

  return (
    <div className="space-y-4">
      {scorecard.innings.length > 1 && (
        <div className="flex gap-2" role="tablist" aria-label="Innings selector">
          {scorecard.innings.map((i) => (
            <button
              key={i.innings}
              type="button"
              role="tab"
              aria-selected={inn.innings === i.innings}
              onClick={() => setSelectedInnings(i.innings)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                inn.innings === i.innings
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              {i.battingTeam} · {i.runs}/{i.wickets} ({i.overs})
            </button>
          ))}
        </div>
      )}

      {/* Batting */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
        <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Batting · {inn.battingTeamName}
          </h3>
          <span className="font-mono text-xs font-bold text-emerald-300 tabular-nums">
            {inn.runs}/{inn.wickets} ({inn.overs})
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800/80 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3.5 py-2 font-semibold">Batter</th>
                <th className="px-2 py-2 text-right font-semibold">R</th>
                <th className="px-2 py-2 text-right font-semibold">B</th>
                <th className="px-2 py-2 text-right font-semibold">4s</th>
                <th className="px-2 py-2 text-right font-semibold">6s</th>
                <th className="px-3.5 py-2 text-right font-semibold">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {inn.batters.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3.5 py-5 text-center text-slate-500">
                    No batters have faced a delivery yet.
                  </td>
                </tr>
              ) : (
                inn.batters.map((b) => (
                  <tr key={b.name} className={b.isStriker ? 'bg-emerald-500/5' : ''}>
                    <td className="px-3.5 py-2">
                      <div className="font-semibold text-slate-100">
                        {b.name}
                        {(b.isStriker || b.isNonStriker) && !b.out && (
                          <span className="ml-1 text-emerald-400">*</span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {b.out ? b.dismissal : 'not out'}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right font-mono font-bold text-white tabular-nums">
                      {b.runs}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-slate-400 tabular-nums">
                      {b.balls}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-sky-400 tabular-nums">
                      {b.fours}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-amber-400 tabular-nums">
                      {b.sixes}
                    </td>
                    <td className="px-3.5 py-2 text-right font-mono text-slate-300 tabular-nums">
                      {b.strikeRate.toFixed(1)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 px-3.5 py-2 text-[11px] text-slate-400">
          <span>
            Extras: <strong className="text-slate-200">{inn.extras.total}</strong> (wd{' '}
            {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb {inn.extras.legByes})
          </span>
          <span className="tabular-nums">
            Boundaries: {inn.fours} {inn.fours === 1 ? 'four' : 'fours'} · {inn.sixes}{' '}
            {inn.sixes === 1 ? 'six' : 'sixes'}
          </span>
        </div>
      </div>

      {/* Bowling */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
        <div className="border-b border-slate-800 px-3.5 py-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Bowling · {inn.bowlingTeamName}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800/80 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3.5 py-2 font-semibold">Bowler</th>
                <th className="px-2 py-2 text-right font-semibold">O</th>
                <th className="px-2 py-2 text-right font-semibold">M</th>
                <th className="px-2 py-2 text-right font-semibold">R</th>
                <th className="px-2 py-2 text-right font-semibold">W</th>
                <th className="px-3.5 py-2 text-right font-semibold">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {inn.bowlers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3.5 py-5 text-center text-slate-500">
                    No overs bowled yet.
                  </td>
                </tr>
              ) : (
                inn.bowlers.map((bw) => (
                  <tr key={bw.name} className={bw.isCurrent ? 'bg-sky-500/5' : ''}>
                    <td className="px-3.5 py-2 font-semibold text-slate-100">
                      {bw.name}
                      {bw.isCurrent && <span className="ml-1 text-sky-400">•</span>}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-slate-300 tabular-nums">
                      {bw.overs}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-slate-400 tabular-nums">
                      {bw.maidens}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-slate-300 tabular-nums">
                      {bw.runsConceded}
                    </td>
                    <td className="px-2 py-2 text-right font-mono font-bold text-rose-400 tabular-nums">
                      {bw.wickets}
                    </td>
                    <td className="px-3.5 py-2 text-right font-mono text-slate-300 tabular-nums">
                      {bw.economy.toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manhattan Over-by-Over Runs Chart */}
      {inn.overSummaries.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Over-by-Over (Manhattan)
            </h3>
            <span className="text-[10px] text-slate-500">Runs &amp; Wickets per over</span>
          </div>
          <div className="mt-3 flex items-end gap-2 h-24 pt-4">
            {(() => {
              const maxRuns = Math.max(12, ...inn.overSummaries.map((o) => o.runs));
              return inn.overSummaries.map((ov) => {
                const pct = Math.max(10, Math.round((ov.runs / maxRuns) * 100));
                return (
                  <div key={ov.overNumber} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                    <span className="font-mono text-[10px] font-bold text-slate-300 tabular-nums">
                      {ov.runs}
                      {ov.wickets > 0 && (
                        <span className="ml-0.5 text-rose-400">/{ov.wickets}W</span>
                      )}
                    </span>
                    <div
                      style={{ height: `${pct}%` }}
                      className={`w-full max-w-[32px] rounded-t-md transition-all ${
                        ov.wickets > 0
                          ? 'bg-gradient-to-t from-rose-600/80 to-rose-400'
                          : ov.runs >= 11
                            ? 'bg-gradient-to-t from-amber-600/80 to-amber-400'
                            : 'bg-gradient-to-t from-emerald-700/80 to-emerald-400'
                      }`}
                    />
                    <span className="font-mono text-[10px] text-slate-500">Ov {ov.overNumber}</span>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}

      {/* Fall of Wickets */}
      {inn.fallOfWickets.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Fall of Wickets
          </h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {inn.fallOfWickets.map((f) => (
              <span
                key={f.wicketNumber}
                className="rounded-lg border border-rose-500/20 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-200 tabular-nums"
              >
                <strong>
                  {f.wicketNumber}-{f.score}
                </strong>{' '}
                {f.batter} ({f.over})
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
