import { Bell, BellOff, LogIn, LogOut, Monitor, Moon, Radio, RefreshCw, Shield, Sun, User as UserIcon } from 'lucide-react';
import type { ConnectionStatus, Match, User } from '../types';

export type ThemeMode = 'system' | 'dark' | 'light';

interface HeaderProps {
  matches: Match[];
  activeMatchId: string;
  onSelectMatch: (id: string) => void;
  status: ConnectionStatus;
  latencyMs: number | null;
  replayedCount: number;
  user: User | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  pushSupported: boolean;
  pushEnabled: boolean;
  onTogglePush: () => void;
  onReconnect: () => void;
  themeMode: ThemeMode;
  onCycleTheme: () => void;
}

const STATUS_STYLES: Record<ConnectionStatus, { label: string; dot: string; badge: string }> = {
  live: {
    label: 'LIVE',
    dot: 'bg-emerald-400 animate-pulse',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  replaying: {
    label: 'SYNCING',
    dot: 'bg-sky-400 animate-pulse',
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  },
  connecting: {
    label: 'CONNECTING',
    dot: 'bg-amber-400 animate-pulse',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  reconnecting: {
    label: 'RETRYING',
    dot: 'bg-amber-400 animate-pulse',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  offline: {
    label: 'OFFLINE',
    dot: 'bg-rose-400',
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  },
};

export function Header({
  matches,
  activeMatchId,
  onSelectMatch,
  status,
  latencyMs,
  replayedCount,
  user,
  onOpenAuth,
  onLogout,
  pushSupported,
  pushEnabled,
  onTogglePush,
  onReconnect,
  themeMode,
  onCycleTheme,
}: HeaderProps) {
  const s = STATUS_STYLES[status];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070B14]/88 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        {/* Brand */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 shadow-lg shadow-emerald-950/50">
            <Radio className="h-4 w-4 text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-extrabold tracking-tight text-white sm:text-base">
                Krikbuzz <span className="text-emerald-400">Live</span>
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wider ${s.badge}`}
                role="status"
                aria-live="polite"
                title={replayedCount > 0 ? `Synced ${replayedCount} missed balls` : 'WebSocket status'}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
                {s.label}
                {status === 'live' && latencyMs !== null && (
                  <span className="hidden font-mono text-[9px] opacity-80 sm:inline tabular-nums">
                    {latencyMs}ms
                  </span>
                )}
              </span>
            </div>
            {/* Match switcher pills on mobile/desktop */}
            <div className="mt-0.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {matches.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMatch(m.id)}
                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    m.id === activeMatchId
                      ? 'bg-slate-800 text-emerald-300 ring-1 ring-emerald-500/40'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                  }`}
                >
                  {m.shortTitle}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          {status !== 'live' && (
            <button
              type="button"
              onClick={onReconnect}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              aria-label="Reconnect live feed"
              title="Reconnect live feed"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          )}

          {pushSupported && (
            <button
              type="button"
              onClick={onTogglePush}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                pushEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700/80 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
              aria-label={pushEnabled ? 'Wicket alerts enabled' : 'Enable wicket push alerts'}
              title={pushEnabled ? 'Wicket alerts ON' : 'Enable wicket alerts'}
            >
              {pushEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={onCycleTheme}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            aria-label={`Theme: ${themeMode} (click to switch)`}
            title={`Theme: ${themeMode}`}
          >
            {themeMode === 'light' ? (
              <Sun className="h-3.5 w-3.5 text-amber-400" />
            ) : themeMode === 'dark' ? (
              <Moon className="h-3.5 w-3.5 text-sky-300" />
            ) : (
              <Monitor className="h-3.5 w-3.5 text-emerald-300" />
            )}
          </button>

          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1.5 text-xs sm:flex">
                {user.role === 'admin' ? (
                  <Shield className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                ) : (
                  <UserIcon className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                )}
                <span className="max-w-[100px] truncate font-medium text-slate-200">{user.name}</span>
                {user.role === 'admin' && (
                  <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                    Admin
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 text-xs font-medium text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                aria-label="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
