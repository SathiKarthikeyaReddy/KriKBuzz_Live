import { useEffect } from 'react';
import { ArrowUpRight } from 'lucide-react';

interface IntroSplashProps {
  onEnter: () => void;
}

export function IntroSplash({ onEnter }: IntroSplashProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        onEnter();
      }
    };
    window.addEventListener('keydown', onKey);
    const autoTimer = window.setTimeout(onEnter, 3600);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(autoTimer);
    };
  }, [onEnter]);

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#05080F] text-white"
      role="dialog"
      aria-label="Krikbuzz Live intro"
    >
      {/* Ambient stadium spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_50%,rgba(16,185,129,0.22),transparent_70%)]"
      />

      <button
        type="button"
        onClick={onEnter}
        className="absolute right-5 top-5 inline-flex items-center gap-1 rounded-full border border-slate-700/80 bg-slate-900/80 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300 backdrop-blur-md transition hover:border-emerald-400 hover:text-white"
      >
        Skip intro
        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {/* Animated SVG: Cricket ball smashing through wicket stumps */}
      <div className="relative flex flex-col items-center px-6 text-center">
        <svg
          viewBox="0 0 360 220"
          className="h-44 w-72 overflow-visible sm:h-52 sm:w-88"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="stumpGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fde68a" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
            <radialGradient id="ballGrad" cx="35%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="55%" stopColor="#059669" />
              <stop offset="100%" stopColor="#022c22" />
            </radialGradient>
            <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="4" result="coloredBlur" />
              <feMerge>
                <feMergeNode in="coloredBlur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Ground crease line */}
          <line
            x1="75"
            y1="186"
            x2="285"
            y2="186"
            stroke="rgba(148,163,184,0.35)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Off stump */}
          <rect
            x="148"
            y="82"
            width="10"
            height="104"
            rx="4"
            fill="url(#stumpGrad)"
            className="intro-stump-left"
          />
          {/* Middle stump (cartwheels on impact!) */}
          <rect
            x="175"
            y="82"
            width="10"
            height="104"
            rx="4"
            fill="url(#stumpGrad)"
            className="intro-stump-middle"
          />
          {/* Leg stump */}
          <rect
            x="202"
            y="82"
            width="10"
            height="104"
            rx="4"
            fill="url(#stumpGrad)"
            className="intro-stump-right"
          />

          {/* Bails flying apart */}
          <rect
            x="151"
            y="74"
            width="28"
            height="6"
            rx="3"
            fill="#fef3c7"
            className="intro-bail-left"
          />
          <rect
            x="181"
            y="74"
            width="28"
            height="6"
            rx="3"
            fill="#fef3c7"
            className="intro-bail-right"
          />

          {/* Impact shockwave ring */}
          <circle
            cx="180"
            cy="128"
            r="8"
            fill="none"
            stroke="#34d399"
            strokeWidth="3"
            filter="url(#glow)"
            className="intro-shockwave"
          />

          {/* Impact sparks */}
          <g className="intro-sparks" filter="url(#glow)">
            <line x1="180" y1="128" x2="140" y2="95" stroke="#fbbf24" strokeWidth="3" strokeLinecap="round" />
            <line x1="180" y1="128" x2="225" y2="90" stroke="#fbbf24" strokeWidth="3" strokeLinecap="round" />
            <line x1="180" y1="128" x2="132" y2="142" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="180" y1="128" x2="232" y2="148" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="180" y1="128" x2="182" y2="72" stroke="#f87171" strokeWidth="2.5" strokeLinecap="round" />
          </g>

          {/* Cricket ball trajectory streak */}
          <line
            x1="0"
            y1="150"
            x2="178"
            y2="128"
            stroke="rgba(52,211,153,0.45)"
            strokeWidth="4"
            strokeLinecap="round"
            className="intro-streak"
          />

          {/* Flying cricket ball */}
          <g className="intro-ball" filter="url(#glow)">
            <circle cx="0" cy="0" r="14" fill="url(#ballGrad)" />
            <path
              d="M-6 -10 C -1 -4, -1 4, -6 10"
              stroke="#ecfdf5"
              strokeWidth="1.6"
              strokeDasharray="2.5 2"
              fill="none"
            />
            <path
              d="M6 -10 C 1 -4, 1 4, 6 10"
              stroke="#ecfdf5"
              strokeWidth="1.6"
              strokeDasharray="2.5 2"
              fill="none"
            />
          </g>
        </svg>

        <h1 className="intro-wordmark mt-2 text-3xl font-black tracking-[0.2em] text-white sm:text-5xl">
          KRIKBUZZ <span className="text-emerald-400">LIVE</span>
        </h1>
        <p className="intro-sub mt-2 text-xs font-medium uppercase tracking-[0.24em] text-slate-400 sm:text-sm">
          Every ball · Every wicket · Real time
        </p>

        <button
          type="button"
          onClick={onEnter}
          className="intro-sub mt-6 rounded-full bg-emerald-500 px-6 py-2.5 text-xs font-extrabold uppercase tracking-widest text-slate-950 shadow-lg shadow-emerald-950/60 transition hover:bg-emerald-400"
        >
          Enter Match Centre
        </button>
      </div>
    </div>
  );
}
