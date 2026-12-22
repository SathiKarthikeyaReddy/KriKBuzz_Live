import { useState } from 'react';
import { Shield, Zap } from 'lucide-react';
import { api, ApiError } from '../api/client';

interface AdminPanelProps {
  matchId: string;
  token: string;
}

const OUTCOMES = [
  { id: 'random', label: 'Random Ball', style: 'bg-slate-800 text-slate-200 border-slate-700' },
  { id: 'four', label: '4', style: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
  { id: 'six', label: '6', style: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  { id: 'wicket', label: 'W', style: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
  { id: 'wide', label: 'WD', style: 'bg-purple-500/20 text-purple-300 border-purple-500/40' },
  { id: 'dot', label: 'Dot', style: 'bg-slate-800 text-slate-400 border-slate-700' },
];

export function AdminPanel({ matchId, token }: AdminPanelProps) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const trigger = async (outcome: string, count = 1) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.simulate(matchId, { outcome, count }, token);
      setMsg(
        `Simulated ${res.balls.length} ball${res.balls.length === 1 ? '' : 's'} (latest seq #${res.ball?.seq ?? '—'}).`
      );
    } catch (err) {
      setMsg(err instanceof ApiError ? err.message : 'Simulation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Admin simulator controls"
      className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
          <Shield className="h-3.5 w-3.5" aria-hidden="true" />
          Admin Match Controls
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void trigger('random', 6)}
          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
        >
          <Zap className="h-3 w-3" aria-hidden="true" />
          Simulate 1 Over
        </button>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {OUTCOMES.map((o) => (
          <button
            key={o.id}
            type="button"
            disabled={busy}
            onClick={() => void trigger(o.id, 1)}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition hover:brightness-125 disabled:opacity-50 ${o.style}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {msg && <p className="mt-2 text-[11px] text-amber-200/80">{msg}</p>}
    </section>
  );
}
