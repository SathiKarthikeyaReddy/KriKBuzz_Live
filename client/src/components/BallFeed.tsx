import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { Ball } from '../types';

interface BallFeedProps {
  balls: Ball[];
}

type FeedFilter = 'all' | 'boundaries' | 'wickets';

function getBadge(ball: Ball): { text: string; className: string } {
  if (ball.isWicket) return { text: 'W', className: 'bg-rose-500 text-white border-rose-400' };
  if (ball.extraType === 'wide')
    return { text: ball.extras > 1 ? `${ball.extras}WD` : 'WD', className: 'bg-purple-500/20 text-purple-200 border-purple-400/40' };
  if (ball.extraType === 'no_ball')
    return { text: 'NB', className: 'bg-purple-500/20 text-purple-200 border-purple-400/40' };
  if (ball.runsOffBat === 6) return { text: '6', className: 'bg-amber-400 text-slate-950 border-amber-200' };
  if (ball.runsOffBat === 4) return { text: '4', className: 'bg-sky-400 text-slate-950 border-sky-200' };
  if (ball.runsOffBat === 0) return { text: '•', className: 'bg-slate-800 text-slate-400 border-slate-700' };
  return { text: String(ball.runsOffBat), className: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40' };
}

export function BallFeed({ balls }: BallFeedProps) {
  const [filter, setFilter] = useState<FeedFilter>('all');
  const ordered = [...balls]
    .sort((a, b) => b.seq - a.seq)
    .filter((b) => {
      if (filter === 'boundaries') return b.runsOffBat === 4 || b.runsOffBat === 6;
      if (filter === 'wickets') return b.isWicket;
      return true;
    });

  if (balls.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center">
        <p className="text-sm font-medium text-slate-300">Waiting for the first delivery…</p>
        <p className="mt-1 text-xs text-slate-500">Live balls will stream here automatically.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5" role="log" aria-label="Ball-by-ball commentary feed" aria-live="polite">
      <div className="flex items-center gap-1.5" role="group" aria-label="Filter commentary">
        {(
          [
            { id: 'all', label: 'All Balls' },
            { id: 'boundaries', label: '4s & 6s' },
            { id: 'wickets', label: 'Wickets' },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
              filter === f.id
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {ordered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-6 text-center text-xs text-slate-400">
          No {filter === 'wickets' ? 'wickets' : 'boundaries'} recorded in this innings yet.
        </div>
      ) : (
        ordered.slice(0, 60).map((ball, idx) => {
        const badge = getBadge(ball);
        const isEndOfOver = ball.isLegal && ball.ballInOver === 6;

        return (
          <div key={ball.id}>
            <article
              className={`card-3d scroll-3d-item group flex gap-3 rounded-xl border p-3 transition ${
                idx === 0
                  ? 'animate-slide-in border-emerald-500/30 bg-slate-900/95'
                  : 'border-slate-800/70 bg-slate-900/60 hover:border-slate-700'
              }`}
            >
              <div className="flex flex-col items-center gap-1 shrink-0 w-11">
                <span className="font-mono text-[11px] font-semibold text-slate-400 tabular-nums">
                  {ball.displayOver}
                </span>
                <span
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-full border font-mono text-xs font-extrabold ${badge.className}`}
                >
                  {badge.text}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <p className="text-xs font-semibold text-slate-200">
                    {ball.bowler} <span className="text-slate-500 font-normal">to</span> {ball.batter}
                  </p>
                  <div className="flex items-center gap-1.5">
                    {ball.commentarySource === 'ai' && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                        AI
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                      Inn {ball.innings}
                    </span>
                  </div>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{ball.commentary}</p>
              </div>
            </article>

            {isEndOfOver && (
              <div className="my-2 flex items-center gap-2 px-2">
                <div className="h-px flex-1 bg-slate-800" />
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                  End of Over {ball.overNumber}
                </span>
                <div className="h-px flex-1 bg-slate-800" />
              </div>
            )}
          </div>
        );
      })
      )}
    </div>
  );
}
