import { useState } from 'react';
import { Award, CheckCircle2, Clock, Lock, Trophy } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { LeaderboardEntry, MatchScorecard, Prediction, PredictionBucket, User } from '../types';

interface PredictionPanelProps {
  matchId: string;
  scorecard: MatchScorecard;
  user: User | null;
  token: string | null;
  myPredictions: Prediction[];
  leaderboard: LeaderboardEntry[];
  onPredicted: (prediction: Prediction) => void;
  onOpenAuth: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; sub: string }> = [
  { value: '0-5', label: '0–5', sub: 'Tight over' },
  { value: '6-10', label: '6–10', sub: 'Steady over' },
  { value: '11+', label: '11+', sub: 'Big over!' },
];

export function PredictionPanel({
  matchId,
  scorecard,
  user,
  token,
  myPredictions,
  leaderboard,
  onPredicted,
  onOpenAuth,
}: PredictionPanelProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const target = scorecard.nextPredictableOver;
  const alreadyPredicted =
    target !== null &&
    myPredictions.some(
      (p) =>
        p.cycle === scorecard.cycle &&
        p.innings === target.innings &&
        p.overNumber === target.over
    );
  const existingChoice =
    target !== null
      ? myPredictions.find(
          (p) =>
            p.cycle === scorecard.cycle &&
            p.innings === target.innings &&
            p.overNumber === target.over
        )
      : undefined;

  const submitBucket = async (bucket: PredictionBucket) => {
    if (!user || !token) {
      onOpenAuth();
      return;
    }
    if (!target) return;
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const res = await api.createPrediction(
        matchId,
        { innings: target.innings, over: target.over, bucket },
        token
      );
      onPredicted(res.prediction);
      setSuccess(`Locked in ${bucket} runs for Innings ${target.innings}, Over ${target.over}!`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit prediction.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Predictor card */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">Predict Next Over</h3>
            <p className="mt-0.5 text-[11px] text-slate-400">
              10 pts exact bucket · 3 pts adjacent · locks when over begins
            </p>
          </div>
          {target ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
              <Clock className="h-3 w-3" aria-hidden="true" />
              Inn {target.innings} · Ov {target.over}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[10px] font-bold uppercase text-slate-400">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Closed
            </span>
          )}
        </div>

        {!target ? (
          <p className="mt-3 rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-3 text-center text-xs text-slate-400">
            No upcoming over open right now. Predictions open for the next match cycle shortly.
          </p>
        ) : alreadyPredicted && existingChoice ? (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>
              Your pick for <strong>Inn {target.innings}, Over {target.over}</strong> is locked:{' '}
              <strong className="font-mono">{existingChoice.bucket} runs</strong>.
            </span>
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => (
              <button
                key={b.value}
                type="button"
                disabled={submitting}
                onClick={() => void submitBucket(b.value)}
                className="group flex flex-col items-center justify-center rounded-xl border border-slate-700/90 bg-slate-950/70 px-2 py-3 text-center transition hover:border-emerald-400/70 hover:bg-emerald-500/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-50"
              >
                <span className="font-mono text-lg font-extrabold text-white group-hover:text-emerald-300 tabular-nums">
                  {b.label}
                </span>
                <span className="mt-0.5 text-[10px] font-medium text-slate-400">{b.sub}</span>
              </button>
            ))}
          </div>
        )}

        {!user && target && (
          <p className="mt-2.5 text-center text-[11px] text-slate-400">
            <button
              type="button"
              onClick={onOpenAuth}
              className="font-semibold text-emerald-400 underline-offset-2 hover:underline"
            >
              Sign in
            </button>{' '}
            to lock in predictions and climb the leaderboard.
          </p>
        )}

        {error && (
          <p role="alert" className="mt-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300">
            {error}
          </p>
        )}
        {success && !alreadyPredicted && (
          <p role="status" className="mt-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
            {success}
          </p>
        )}
      </section>

      {/* My recent picks */}
      {user && myPredictions.length > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
            <Award className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            My Predictions
          </h3>
          <div className="mt-2 space-y-1.5 max-h-44 overflow-y-auto pr-1">
            {myPredictions.slice(0, 12).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/60 px-2.5 py-1.5 text-xs"
              >
                <span className="text-slate-300 tabular-nums">
                  Inn {p.innings} · Ov {p.overNumber} ·{' '}
                  <strong className="font-mono text-white">{p.bucket}</strong>
                </span>
                {p.scored ? (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                      p.pointsAwarded === 10
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : p.pointsAwarded === 3
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {p.actualRuns} runs · +{p.pointsAwarded} pts
                  </span>
                ) : (
                  <span className="text-[10px] font-medium text-sky-400">Pending</span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Live Leaderboard */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
          <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
          Live Leaderboard
        </h3>
        {leaderboard.length === 0 ? (
          <p className="mt-3 text-center text-xs text-slate-500">
            No predictions yet — be the first to predict the next over!
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {/* Top-3 Podium */}
            {leaderboard.length >= 2 && (
              <div className="grid grid-cols-3 gap-2">
                {leaderboard.slice(0, 3).map((entry) => (
                  <div
                    key={`podium-${entry.userId}`}
                    className={`rounded-xl border p-2 text-center ${
                      entry.rank === 1
                        ? 'border-amber-400/50 bg-amber-500/10'
                        : entry.rank === 2
                          ? 'border-slate-400/40 bg-slate-800/60'
                          : 'border-amber-700/40 bg-amber-900/10'
                    }`}
                  >
                    <div className="font-mono text-[10px] font-extrabold text-amber-300">
                      #{entry.rank}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] font-bold text-white">
                      {entry.userName}
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-extrabold text-emerald-300 tabular-nums">
                      {entry.points} pts
                    </div>
                  </div>
                ))}
              </div>
            )}

            <ol className="space-y-1.5">
              {leaderboard.slice(0, 15).map((entry) => {
              const isMe = user?.id === entry.userId;
              return (
                <li
                  key={entry.userId}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                    isMe
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-slate-800/70 bg-slate-950/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                        entry.rank === 1
                          ? 'bg-amber-400 text-slate-950'
                          : entry.rank === 2
                            ? 'bg-slate-300 text-slate-950'
                            : entry.rank === 3
                              ? 'bg-amber-700 text-white'
                              : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {entry.rank}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-slate-100">
                        {entry.userName} {isMe && <span className="text-emerald-400">(you)</span>}
                      </div>
                      <div className="text-[10px] text-slate-500 tabular-nums">
                        {entry.exactHits} exact · {entry.adjacentHits} close · {entry.predictions}{' '}
                        {entry.predictions === 1 ? 'pick' : 'picks'}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-extrabold text-amber-300 tabular-nums">
                    {entry.points}
                    <span className="ml-0.5 text-[10px] font-medium text-slate-500">pts</span>
                  </span>
                </li>
              );
            })}
            </ol>
          </div>
        )}
      </section>
    </div>
  );
}
