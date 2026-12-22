import { Sparkles } from 'lucide-react';
import type { InningsSummary } from '../types';

interface InningsSummaryCardProps {
  summaries: InningsSummary[];
}

export function InningsSummaryCard({ summaries }: InningsSummaryCardProps) {
  if (summaries.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {summaries.map((sum) => (
        <article
          key={sum.id}
          className="animate-slide-in rounded-2xl border border-emerald-500/25 bg-gradient-to-r from-emerald-950/40 via-slate-900/90 to-slate-900/90 p-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Innings {sum.innings} Summary · {sum.battingTeam}
            </div>
            <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-400">
              {sum.source === 'ai' ? 'AI Verified' : 'Match Stats'}
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-200">{sum.summary}</p>
          <ul className="mt-2 space-y-1">
            {sum.highlights.map((h, i) => (
              <li key={i} className="flex items-start gap-2 text-xs text-slate-300">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}
