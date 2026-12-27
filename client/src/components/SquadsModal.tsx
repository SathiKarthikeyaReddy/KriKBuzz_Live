import { useEffect } from 'react';
import { Users, X } from 'lucide-react';
import type { Match } from '../types';

interface SquadsModalProps {
  open: boolean;
  match: Match;
  onClose: () => void;
}

export function SquadsModal({ open, match, onClose }: SquadsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="squads-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-slide-in max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-[#0F172A] p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2 id="squads-modal-title" className="text-sm font-extrabold text-white">
              Playing XIs · {match.shortTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close squads"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {[match.teamA, match.teamB].map((team) => (
            <section
              key={team.code}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-bold text-white">{team.name}</span>
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                  {team.code}
                </span>
              </div>
              <ol className="mt-2.5 space-y-1.5">
                {team.players.map((player, idx) => (
                  <li
                    key={player}
                    className="flex items-center gap-2.5 text-xs text-slate-200"
                  >
                    <span className="w-5 font-mono text-[10px] font-semibold text-slate-500 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="truncate font-medium">{player}</span>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
