import { useRef, useState, type FormEvent } from 'react';
import { Mic, MicOff, Send, ShieldCheck, Sparkles, AlertTriangle } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { AskResponse } from '../types';

interface AskPanelProps {
  matchId: string;
}

interface QaItem {
  id: string;
  question: string;
  response: AskResponse;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'How many fours and sixes?',
  'What is the current run rate?',
  'What is the weather forecast?',
];

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const VOICE_LANGS = [
  { code: 'en-IN', label: 'EN' },
  { code: 'hi-IN', label: 'हिं' },
  { code: 'ta-IN', label: 'த' },
  { code: 'te-IN', label: 'తె' },
] as const;

export function AskPanel({ matchId }: AskPanelProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<QaItem[]>([]);
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<string>('en-IN');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const voiceSupported = typeof window !== 'undefined' && getSpeechRecognitionCtor() !== null;

  const submitQuestion = async (qText: string) => {
    const clean = qText.trim();
    if (!clean || loading) return;
    setLoading(true);
    setError(null);
    try {
      const response = await api.askMatch(matchId, clean);
      setHistory((prev) => [
        { id: `${Date.now()}-${Math.random()}`, question: clean, response },
        ...prev,
      ]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to ask the match right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = voiceLang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  return (
    <section
      aria-label="Ask the match AI assistant"
      className="flex h-[380px] lg:h-[calc(100vh-250px)] lg:max-h-[420px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
        <div className="flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Ask the Match
          </h3>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[9px] font-semibold text-sky-300">
          <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
          Data-Grounded
        </span>
      </div>

      {/* Content */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void submitQuestion(s)}
              className="rounded-full border border-slate-700/80 bg-slate-950/70 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-300"
            >
              {s}
            </button>
          ))}
        </div>

        {loading && (
          <div className="animate-pulse rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-300">
            Checking recorded ball-by-ball stats…
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-300">
            {error}
          </p>
        )}

        {history.length === 0 && !loading ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-5 text-center">
            <p className="text-xs text-slate-300">
              Ask any question about this match — I verify every number against stored deliveries and
              refuse to guess missing data.
            </p>
          </div>
        ) : (
          history.map((item) => (
            <article
              key={item.id}
              className="animate-slide-in rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs"
            >
              <p className="font-semibold text-emerald-300">Q: {item.question}</p>
              <p className="mt-1.5 leading-relaxed text-slate-200">{item.response.answer}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                {item.response.refused ? (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-300">
                    <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                    Refused (not in match data)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-300">
                    <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
                    Verified · {item.response.provider}
                  </span>
                )}
                {item.response.sources.map((src) => (
                  <span key={src} className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-400">
                    {src}
                  </span>
                ))}
              </div>
            </article>
          ))
        )}
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="border-t border-slate-800 p-2.5">
        <div className="flex items-center gap-2">
          <label htmlFor="ask-input" className="sr-only">
            Ask a question about the match
          </label>
          <input
            id="ask-input"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={300}
            placeholder="Who is the top scorer?"
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
          />
          {voiceSupported && (
            <>
              <select
                aria-label="Voice language"
                value={voiceLang}
                onChange={(e) => setVoiceLang(e.target.value)}
                className="h-9 rounded-xl border border-slate-700 bg-slate-950/90 px-2 py-0 text-[11px] font-bold leading-none text-slate-300 focus:border-emerald-400 focus:outline-none"
              >
                {VOICE_LANGS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={toggleVoice}
                aria-label={listening ? 'Stop voice input' : 'Ask with voice'}
                title={listening ? 'Listening… click to stop' : 'Voice Ask the Match'}
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                  listening
                    ? 'border-rose-400 bg-rose-500 text-white animate-pulse'
                    : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-emerald-400/50 hover:text-emerald-300'
                }`}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
            </>
          )}
          <button
            type="submit"
            disabled={loading || !question.trim()}
            aria-label="Ask question"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 transition hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </section>
  );
}
