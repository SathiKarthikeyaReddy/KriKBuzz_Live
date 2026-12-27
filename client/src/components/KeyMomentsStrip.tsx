import { Flame, Sparkles } from 'lucide-react';
import type { Ball } from '../types';

interface KeyMomentsStripProps {
  balls: Ball[];
}

export function KeyMomentsStrip({ balls }: KeyMomentsStripProps) {
  const moments = balls
    .filter((b) => b.isWicket || b.runsOffBat === 4 || b.runsOffBat === 6)
    .slice(-10)
    .reverse();

  if (moments.length === 0) return null;

  return (
    <section aria-label="Key moments" className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
          <Flame className="h-3.5 w-3.5" aria-hidden="true" />
          Key Moments ({moments.length})
        </span>
        <span className="text-[10px] text-slate-500">Swipe turning points →</span>
      </div>

      <div className="flex gap-2.5 overflow-x-auto pb-1.5">
        {moments.map((b) => {
          const tone = b.isWicket
            ? 'border-rose-500/40 from-rose-950/50 to-slate-900/90'
            : b.runsOffBat === 6
              ? 'border-amber-500/40 from-amber-950/40 to-slate-900/90'
              : 'border-sky-500/40 from-sky-950/40 to-slate-900/90';

          const badge = b.isWicket
            ? 'bg-rose-500 text-white'
            : b.runsOffBat === 6
              ? 'bg-amber-400 text-slate-950'
              : 'bg-sky-400 text-slate-950';

          return (
            <article
              key={b.id}
              className={`card-3d min-w-[210px] max-w-[210px] shrink-0 rounded-xl border bg-gradient-to-br p-3 ${tone}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold text-slate-400 tabular-nums">
                  Inn {b.innings} · {b.displayOver}
                </span>
                <span className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold ${badge}`}>
                  {b.isWicket ? 'WICKET' : `${b.runsOffBat} RUNS`}
                </span>
              </div>
              <p className="mt-1.5 truncate text-xs font-bold text-white">
                {b.batter} <span className="font-normal text-slate-400">vs</span> {b.bowler}
              </p>
              <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-300">
                {b.commentary}
              </p>
              {b.commentarySource === 'ai' && (
                <span className="mt-1.5 inline-flex items-center gap-0.5 text-[9px] font-bold uppercase text-emerald-300">
                  <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                  AI
                </span>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
