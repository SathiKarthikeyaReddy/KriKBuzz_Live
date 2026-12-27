import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { ChatMessage, User } from '../types';

interface ChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  user: User | null;
  token: string | null;
  onMessageSent: (msg: ChatMessage) => void;
  onOpenAuth: () => void;
}

const QUICK_REACTIONS = ['🔥 What a shot!', '6️⃣ SIX!', '😱 WICKET!', '👏 Great bowling!', "Let's go!"];

export function ChatPanel({
  matchId,
  messages,
  user,
  token,
  onMessageSent,
  onOpenAuth,
}: ChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !token) {
      onOpenAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setError(null);
    try {
      const res = await api.postChat(matchId, trimmed, token);
      onMessageSent(res.message);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        setError({ status: err.status, message: err.message });
      } else {
        setError({ status: 500, message: 'Failed to send message.' });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      aria-label="Fan chat"
      className="flex h-[380px] lg:h-[calc(100vh-250px)] lg:max-h-[420px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
        <div className="flex items-center gap-1.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">Fan Chat</h3>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[9px] font-semibold text-emerald-300">
            <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
            AI Moderated
          </span>
        </div>
        <span className="text-[10px] text-slate-500">Limit: 5 / 10s</span>
      </div>

      {/* Messages list */}
      <div className="flex-1 space-y-2 overflow-y-auto p-3" role="log" aria-live="polite">
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center">
            <p className="text-xs text-slate-500">
              Quiet in the stands! Start the banter for this match.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = user?.id === msg.userId;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs ${
                    isMine
                      ? 'rounded-br-sm bg-emerald-500/20 text-emerald-50 border border-emerald-500/30'
                      : 'rounded-bl-sm bg-slate-800/90 text-slate-200 border border-slate-700/60'
                  }`}
                >
                  <div className="mb-0.5 flex items-center gap-1.5">
                    <span className="text-[10px] font-bold text-slate-300">
                      {isMine ? 'You' : msg.userName}
                    </span>
                    {msg.userRole === 'admin' && (
                      <span className="rounded bg-amber-500/20 px-1 text-[8px] font-bold uppercase text-amber-300">
                        Admin
                      </span>
                    )}
                    <span className="text-[9px] text-slate-500 tabular-nums">
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="break-words leading-relaxed">{msg.text}</p>
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Inline error (422 moderation / 429 rate limit) */}
      {error && (
        <div
          role="alert"
          className={`mx-3 mb-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
            error.status === 422
              ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
              : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
          }`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {error.status === 422 && <strong>Blocked by moderation: </strong>}
            {error.status === 429 && <strong>Slow down: </strong>}
            {error.message}
          </span>
        </div>
      )}

      {/* Input form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="border-t border-slate-800 p-2.5">
        {!user ? (
          <button
            type="button"
            onClick={onOpenAuth}
            className="w-full rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
          >
            Sign in to join fan chat
          </button>
        ) : (
          <div className="space-y-2">
            <div className="flex gap-1 overflow-x-auto pb-0.5">
              {QUICK_REACTIONS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={sending}
                  onClick={() => setText(chip)}
                  className="shrink-0 rounded-full border border-slate-700/80 bg-slate-950/60 px-2 py-0.5 text-[10px] font-medium text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-300"
                >
                  {chip}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
            <label htmlFor="chat-input" className="sr-only">
              Chat message
            </label>
            <input
              id="chat-input"
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={400}
              placeholder="Cheer your team…"
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              aria-label="Send chat message"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 transition hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
            </div>
          </div>
        )}
      </form>
    </section>
  );
}
