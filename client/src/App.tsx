import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  MessageSquare,
  Radio,
  Sparkles,
  Target,
} from 'lucide-react';
import { api } from './api/client';
import { MatchWsClient } from './api/ws';
import { AdminPanel } from './components/AdminPanel';
import { AnalyticsPanel } from './components/AnalyticsPanel';
import { AskPanel } from './components/AskPanel';
import { AuthModal } from './components/AuthModal';
import { BallFeed } from './components/BallFeed';
import { ChatPanel } from './components/ChatPanel';
import { EventToast, type ToastNotice } from './components/EventToast';
import { Header, type ThemeMode } from './components/Header';
import { InningsSummaryCard } from './components/InningsSummaryCard';
import { IntroSplash } from './components/IntroSplash';
import { KeyMomentsStrip } from './components/KeyMomentsStrip';
import { OfflineBanner } from './components/OfflineBanner';
import { PredictionPanel } from './components/PredictionPanel';
import { ScoreboardHero } from './components/ScoreboardHero';
import { ScorecardTable } from './components/ScorecardTable';
import { SquadsModal } from './components/SquadsModal';
import { useAuth } from './context/AuthContext';
import type {
  Ball,
  ChatMessage,
  ConnectionStatus,
  InningsSummary,
  LeaderboardEntry,
  Match,
  MatchScorecard,
  Prediction,
} from './types';

type LeftTab = 'feed' | 'scorecard' | 'charts';
type RightTab = 'predict' | 'chat' | 'ask';
type MobileTab = 'feed' | 'scorecard' | 'charts' | 'predict' | 'chat' | 'ask';

const CACHE_KEY_PREFIX = 'krikbuzz_cache_';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export default function App() {
  const { user, token, logout } = useAuth();

  const [matches, setMatches] = useState<Match[]>([]);
  const [activeMatchId, setActiveMatchId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('matchId') || 'demo';
  });
  const [match, setMatch] = useState<Match | null>(null);
  const [scorecard, setScorecard] = useState<MatchScorecard | null>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [summaries, setSummaries] = useState<InningsSummary[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<Prediction[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connStatus, setConnStatus] = useState<ConnectionStatus>('connecting');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [replayedCount, setReplayedCount] = useState(0);
  const [lastCachedAt, setLastCachedAt] = useState<string | null>(null);

  const [leftTab, setLeftTab] = useState<LeftTab>('feed');
  const [rightTab, setRightTab] = useState<RightTab>('predict');
  const [mobileTab, setMobileTab] = useState<MobileTab>('feed');
  const [authOpen, setAuthOpen] = useState(false);
  const [squadsOpen, setSquadsOpen] = useState(false);
  const [showIntro, setShowIntro] = useState(() => !sessionStorage.getItem('krikbuzz_intro_seen'));
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const pushToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    setToast({ ...notice, id: `${Date.now()}-${Math.random()}` });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const dismissIntro = useCallback(() => {
    sessionStorage.setItem('krikbuzz_intro_seen', '1');
    setShowIntro(false);
  }, []);

  const [pushSupported, setPushSupported] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [showStickyTicker, setShowStickyTicker] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      setShowStickyTicker(window.scrollY > 220);
      const docH = document.documentElement.scrollHeight - window.innerHeight;
      setScrollPct(docH > 0 ? Math.min(100, Math.round((window.scrollY / docH) * 100)) : 0);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('krikbuzz_theme');
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system';
  });

  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const useDark = themeMode === 'dark' || (themeMode === 'system' && mq.matches);
      root.classList.toggle('dark', useDark);
    };
    apply();
    localStorage.setItem('krikbuzz_theme', themeMode);
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [themeMode]);

  const cycleTheme = () =>
    setThemeMode((m) => (m === 'system' ? 'light' : m === 'light' ? 'dark' : 'system'));

  const lastSeqRef = useRef<number>(0);
  const wsRef = useRef<MatchWsClient | null>(null);

  const latestBall = balls.length > 0 ? balls[balls.length - 1] : null;

  // Save snapshot for offline PWA viewing
  const cacheSnapshot = useCallback(
    (m: Match, sc: MatchScorecard, bs: Ball[]) => {
      try {
        const payload = { match: m, scorecard: sc, balls: bs.slice(-40), savedAt: new Date().toISOString() };
        localStorage.setItem(`${CACHE_KEY_PREFIX}${m.id}`, JSON.stringify(payload));
        setLastCachedAt(payload.savedAt);
      } catch {
        // Ignore storage quota errors
      }
    },
    []
  );

  // Check push support
  useEffect(() => {
    if ('Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window) {
      api
        .getVapidKey()
        .then((res) => setPushSupported(res.enabled))
        .catch(() => setPushSupported(false));
    }
  }, []);

  // Load match list once
  useEffect(() => {
    api
      .listMatches()
      .then((res) => {
        setMatches(res.matches);
        if (res.matches.length > 0 && !res.matches.some((m) => m.id === activeMatchId)) {
          setActiveMatchId(res.matches[0].id);
        }
      })
      .catch(() => undefined);
  }, []);

  // Hydrate active match data
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    lastSeqRef.current = 0;

    async function hydrate() {
      try {
        const [detail, ballsRes, lbRes, chatRes] = await Promise.all([
          api.getMatch(activeMatchId),
          api.getBallsSince(activeMatchId, 0),
          api.getLeaderboard(activeMatchId),
          api.getChat(activeMatchId),
        ]);
        if (cancelled) return;

        setMatch(detail.match);
        setScorecard(detail.scorecard);
        setSummaries(detail.summaries);
        setBalls(ballsRes.balls);
        setLeaderboard(lbRes.leaderboard);
        setChatMessages(chatRes.messages);
        const maxSeq = ballsRes.balls.reduce((m, b) => Math.max(m, b.seq), detail.scorecard.lastSeq);
        lastSeqRef.current = maxSeq;
        cacheSnapshot(detail.match, detail.scorecard, ballsRes.balls);
      } catch {
        if (cancelled) return;
        // Offline fallback from localStorage cache
        try {
          const cachedRaw = localStorage.getItem(`${CACHE_KEY_PREFIX}${activeMatchId}`);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw) as {
              match: Match;
              scorecard: MatchScorecard;
              balls: Ball[];
              savedAt: string;
            };
            setMatch(cached.match);
            setScorecard(cached.scorecard);
            setBalls(cached.balls);
            setLastCachedAt(cached.savedAt);
            setConnStatus('offline');
            return;
          }
        } catch {
          // Ignore parse errors
        }
        setLoadError('Unable to load match data. Please check your connection and retry.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [activeMatchId, cacheSnapshot]);

  // Load user's predictions when signed in
  useEffect(() => {
    if (!token) {
      setMyPredictions([]);
      return;
    }
    api
      .getMyPredictions(activeMatchId, token)
      .then((res) => setMyPredictions(res.predictions))
      .catch(() => undefined);
  }, [activeMatchId, token]);

  // WebSocket live connection + ordered replay-before-live
  useEffect(() => {
    if (loading || !match) return;

    const client = new MatchWsClient(
      activeMatchId,
      () => lastSeqRef.current,
      {
        onStatus: (status, count) => {
          setConnStatus(status);
          if (typeof count === 'number' && count > 0) setReplayedCount(count);
        },
        onLatency: (ms) => setLatencyMs(ms),
        onBall: (ball, freshScorecard, isReplay) => {
          if (ball.seq > lastSeqRef.current) {
            lastSeqRef.current = ball.seq;
          }
          setScorecard(freshScorecard);
          setBalls((prev) => {
            if (prev.some((b) => b.seq === ball.seq)) return prev;
            const next = [...prev, ball].sort((a, b) => a.seq - b.seq).slice(-200);
            cacheSnapshot(match, freshScorecard, next);
            return next;
          });
          if (!isReplay && ball.isWicket) {
            pushToast({
              kind: 'wicket',
              title: `WICKET! ${ball.battingTeam}`,
              body: `${ball.dismissedBatter || ball.batter} out off ${ball.bowler} (${ball.displayOver})`,
            });
          } else if (!isReplay && ball.runsOffBat === 6) {
            pushToast({
              kind: 'six',
              title: `SIX! ${ball.batter}`,
              body: `Maximum off ${ball.bowler} (${ball.displayOver})`,
            });
          }
        },
        onCommentary: (seq, commentary, source) => {
          setBalls((prev) =>
            prev.map((b) => (b.seq === seq ? { ...b, commentary, commentarySource: source } : b))
          );
        },
        onChat: (msg) => {
          setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg].slice(-120)));
        },
        onPredictionScored: (payload) => {
          setLeaderboard(payload.leaderboard);
          pushToast({
            kind: 'prediction',
            title: `Over ${payload.over} Scored`,
            body: `${payload.actualRuns} runs (${payload.actualBucket}) — leaderboard updated!`,
          });
          if (token) {
            api
              .getMyPredictions(activeMatchId, token)
              .then((res) => setMyPredictions(res.predictions))
              .catch(() => undefined);
          }
        },
        onInningsSummary: (sum) => {
          setSummaries((prev) =>
            prev.some((s) => s.cycle === sum.cycle && s.innings === sum.innings) ? prev : [...prev, sum]
          );
        },
        onMatchStatus: (sc) => {
          setScorecard(sc);
          if (sc.status === 'live' && sc.lastSeq >= lastSeqRef.current) {
            // New demo cycle started: keep latest cycle summaries clean
            setSummaries((prev) => prev.filter((s) => s.cycle === sc.cycle));
          }
        },
      }
    );

    wsRef.current = client;

    const handleOnline = () => client.forceReconnect();
    const handleOffline = () => setConnStatus('offline');
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      client.close();
      wsRef.current = null;
    };
  }, [activeMatchId, loading, match?.id, cacheSnapshot, token]);

  const handleTogglePush = async () => {
    try {
      const reg = await navigator.serviceWorker.ready;
      const keyRes = await api.getVapidKey();
      if (!keyRes.enabled || !keyRes.publicKey) return;
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyRes.publicKey) as BufferSource,
      });
      await api.subscribePush(activeMatchId, sub.toJSON(), token);
      setPushEnabled(true);
    } catch {
      setPushEnabled(false);
    }
  };

  const handleSelectMatch = (id: string) => {
    if (id === activeMatchId) return;
    setActiveMatchId(id);
    const url = new URL(window.location.href);
    url.searchParams.set('matchId', id);
    window.history.replaceState({}, '', url.toString());
  };

  return (
    <div className="stadium-glow min-h-screen flex flex-col">
      {showIntro && <IntroSplash onEnter={dismissIntro} />}
      {/* Top Scroll Progress Bar */}
      <div className="fixed top-0 left-0 right-0 z-50 h-0.5 bg-transparent pointer-events-none">
        <div
          className="h-full bg-gradient-to-r from-emerald-400 via-sky-400 to-amber-400 transition-all duration-150"
          style={{ width: `${scrollPct}%` }}
        />
      </div>
      <Header
        matches={matches}
        activeMatchId={activeMatchId}
        onSelectMatch={handleSelectMatch}
        status={connStatus}
        latencyMs={latencyMs}
        replayedCount={replayedCount}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={logout}
        pushSupported={pushSupported}
        pushEnabled={pushEnabled}
        onTogglePush={() => void handleTogglePush()}
        onReconnect={() => wsRef.current?.forceReconnect()}
        themeMode={themeMode}
        onCycleTheme={cycleTheme}
      />

      {showStickyTicker && scorecard && (
        <div className="sticky-ticker sticky top-[57px] z-20 border-b border-slate-800/80 bg-[#070B14]/90 px-3 py-1.5 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-mono font-bold text-white tabular-nums">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>{scorecard.activeInnings.battingTeam}</span>
              <span className="text-emerald-300">
                {scorecard.activeInnings.runs}/{scorecard.activeInnings.wickets}
              </span>
              <span className="text-slate-400">({scorecard.activeInnings.overs})</span>
              <span className="hidden sm:inline text-slate-500">· CRR {scorecard.activeInnings.runRate.toFixed(2)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline text-slate-500">· CRR {scorecard.activeInnings.runRate.toFixed(2)}</span>
              <button
                type="button"
                onClick={() => setSquadsOpen(true)}
                className="rounded-md border border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:text-white"
              >
                Squads
              </button>
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="rounded-md border border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:text-white"
              >
                Top ↑
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 sm:px-5 sm:py-5">
        {connStatus === 'offline' && <OfflineBanner lastCachedAt={lastCachedAt} />}

        {loading && !match ? (
          <div className="space-y-4">
            <div className="h-44 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60" />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="h-80 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60 lg:col-span-7" />
              <div className="h-80 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60 lg:col-span-5" />
            </div>
          </div>
        ) : loadError || !match || !scorecard ? (
          <div className="mx-auto mt-12 max-w-md rounded-2xl border border-rose-500/30 bg-rose-950/20 p-6 text-center">
            <p className="text-sm font-semibold text-rose-200">{loadError || 'Match not found.'}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <ScoreboardHero match={match} scorecard={scorecard} latestBall={latestBall} />

            {/* Compact KPI Strip */}
            {(() => {
              const active = scorecard.activeInnings;
              const cycleActiveBalls = balls.filter(
                (b) => b.cycle === scorecard.cycle && b.innings === scorecard.currentInnings
              );
              const dotBalls = cycleActiveBalls.filter((b) => b.isLegal && b.totalRuns === 0 && !b.isWicket).length;
              const dotPct = active.legalBalls > 0 ? Math.round((dotBalls / active.legalBalls) * 100) : 0;
              const lastCompletedOver = [...active.overSummaries].reverse().find((o) => o.completed);
              const topBatter = [...active.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];

              return (
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="card-3d rounded-xl border border-slate-800/80 bg-slate-900/70 px-3 py-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Last Over
                    </div>
                    <div className="mt-0.5 font-mono text-base font-extrabold text-white tabular-nums">
                      {lastCompletedOver ? `${lastCompletedOver.runs} runs` : '—'}
                    </div>
                  </div>
                  <div className="card-3d rounded-xl border border-slate-800/80 bg-slate-900/70 px-3 py-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Dot Balls
                    </div>
                    <div className="mt-0.5 font-mono text-base font-extrabold text-emerald-300 tabular-nums">
                      {dotPct}%
                    </div>
                  </div>
                  <div className="card-3d rounded-xl border border-slate-800/80 bg-slate-900/70 px-3 py-2.5 min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Top Scorer
                    </div>
                    <div className="mt-0.5 truncate font-mono text-base font-extrabold text-amber-300 tabular-nums">
                      {topBatter ? `${topBatter.name.split(' ').pop()} ${topBatter.runs}` : '—'}
                    </div>
                  </div>
                </div>
              );
            })()}

            <KeyMomentsStrip balls={balls.filter((b) => b.cycle === scorecard.cycle)} />

            {user?.role === 'admin' && token && (
              <AdminPanel matchId={activeMatchId} token={token} />
            )}

            <InningsSummaryCard summaries={summaries} />

            {/* Mobile Tab Bar */}
            <nav
              className="sticky top-[57px] z-20 flex gap-1 overflow-x-auto rounded-xl border border-slate-800 bg-[#0B1220]/95 p-1 backdrop-blur-md lg:hidden"
              role="tablist"
              aria-label="Match sections"
            >
              {(
                [
                  { id: 'feed', label: 'Live', icon: Radio },
                  { id: 'scorecard', label: 'Card', icon: ClipboardList },
                  { id: 'charts', label: 'Charts', icon: BarChart3 },
                  { id: 'predict', label: 'Predict', icon: Target },
                  { id: 'chat', label: 'Chat', icon: MessageSquare },
                  { id: 'ask', label: 'Ask AI', icon: Sparkles },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={mobileTab === id}
                  onClick={() => {
                    setMobileTab(id);
                    if (id === 'feed' || id === 'scorecard' || id === 'charts') setLeftTab(id);
                    else setRightTab(id);
                  }}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-bold transition ${
                    mobileTab === id
                      ? 'bg-emerald-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>

            {/* Mobile View */}
            <div className="lg:hidden">
              {mobileTab === 'feed' && (
                <BallFeed
                  balls={balls.filter((b) => b.cycle === scorecard.cycle)}
                />
              )}
              {mobileTab === 'scorecard' && <ScorecardTable scorecard={scorecard} />}
              {mobileTab === 'charts' && <AnalyticsPanel scorecard={scorecard} />}
              {mobileTab === 'predict' && (
                <PredictionPanel
                  matchId={activeMatchId}
                  scorecard={scorecard}
                  user={user}
                  token={token}
                  myPredictions={myPredictions}
                  leaderboard={leaderboard}
                  onPredicted={(p) => {
                    setMyPredictions((prev) => [p, ...prev]);
                    api.getLeaderboard(activeMatchId).then((r) => setLeaderboard(r.leaderboard)).catch(() => undefined);
                  }}
                  onOpenAuth={() => setAuthOpen(true)}
                />
              )}
              {mobileTab === 'chat' && (
                <ChatPanel
                  matchId={activeMatchId}
                  messages={chatMessages}
                  user={user}
                  token={token}
                  onMessageSent={(m) =>
                    setChatMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]))
                  }
                  onOpenAuth={() => setAuthOpen(true)}
                />
              )}
              {mobileTab === 'ask' && <AskPanel matchId={activeMatchId} />}
            </div>

            {/* Desktop 2-column Broadcast Command Center */}
            <div className="hidden lg:grid lg:grid-cols-12 lg:gap-5">
              {/* Left: Live Commentary / Full Scorecard */}
              <div className="lg:col-span-7 space-y-3">
                <div className="flex gap-2" role="tablist" aria-label="Match view">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={leftTab === 'feed'}
                    onClick={() => {
                      setLeftTab('feed');
                      setMobileTab('feed');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                      leftTab === 'feed'
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                    Ball-by-Ball Feed
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={leftTab === 'scorecard'}
                    onClick={() => {
                      setLeftTab('scorecard');
                      setMobileTab('scorecard');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                      leftTab === 'scorecard'
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                    Full Scorecard
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={leftTab === 'charts'}
                    onClick={() => {
                      setLeftTab('charts');
                      setMobileTab('charts');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                      leftTab === 'charts'
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                    Charts
                  </button>
                </div>

                {leftTab === 'feed' ? (
                  <BallFeed
                    balls={balls.filter((b) => b.cycle === scorecard.cycle)}
                  />
                ) : leftTab === 'scorecard' ? (
                  <ScorecardTable scorecard={scorecard} />
                ) : (
                  <AnalyticsPanel scorecard={scorecard} />
                )}
              </div>

              {/* Right: Predict / Chat / Ask AI */}
              <div className="lg:col-span-5">
                <div className="sticky top-[74px] space-y-3">
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-slate-900/80 p-1" role="tablist" aria-label="Interactive panels">
                    {(
                      [
                        { id: 'predict', label: 'Predict', icon: Target },
                        { id: 'chat', label: 'Fan Chat', icon: MessageSquare },
                        { id: 'ask', label: 'Ask AI', icon: Sparkles },
                      ] as const
                    ).map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={rightTab === id}
                        onClick={() => {
                          setRightTab(id);
                          setMobileTab(id);
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                          rightTab === id
                            ? 'bg-emerald-500 text-slate-950 shadow-sm'
                            : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        {label}
                      </button>
                    ))}
                  </div>

                  {rightTab === 'predict' && (
                    <PredictionPanel
                      matchId={activeMatchId}
                      scorecard={scorecard}
                      user={user}
                      token={token}
                      myPredictions={myPredictions}
                      leaderboard={leaderboard}
                      onPredicted={(p) => {
                        setMyPredictions((prev) => [p, ...prev]);
                        api.getLeaderboard(activeMatchId).then((r) => setLeaderboard(r.leaderboard)).catch(() => undefined);
                      }}
                      onOpenAuth={() => setAuthOpen(true)}
                    />
                  )}
                  {rightTab === 'chat' && (
                    <ChatPanel
                      matchId={activeMatchId}
                      messages={chatMessages}
                      user={user}
                      token={token}
                      onMessageSent={(m) =>
                        setChatMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]))
                      }
                      onOpenAuth={() => setAuthOpen(true)}
                    />
                  )}
                  {rightTab === 'ask' && <AskPanel matchId={activeMatchId} />}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-900/80 py-3 text-center text-[11px] text-slate-600">
        Krikbuzz Live · Real-time WebSocket match centre with replay-safe sync &amp; grounded AI
      </footer>

      {showStickyTicker && (
        <button
          type="button"
          onClick={() => {
            setLeftTab('feed');
            setMobileTab('feed');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="fixed bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full border border-emerald-400/50 bg-emerald-500 px-4 py-1.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-emerald-950/50 transition hover:bg-emerald-400"
        >
          ↑ Latest ball
        </button>
      )}

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
      {match && <SquadsModal open={squadsOpen} match={match} onClose={() => setSquadsOpen(false)} />}
      <EventToast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
