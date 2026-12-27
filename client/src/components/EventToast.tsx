import { Flame, Trophy, X } from 'lucide-react';

export interface ToastNotice {
  id: string;
  kind: 'wicket' | 'six' | 'prediction';
  title: string;
  body: string;
}

interface EventToastProps {
  toast: ToastNotice | null;
  onDismiss: () => void;
}

export function EventToast({ toast, onDismiss }: EventToastProps) {
  if (!toast) return null;

  const tone =
    toast.kind === 'wicket'
      ? 'border-rose-500/50 bg-rose-950/90 text-rose-100'
      : toast.kind === 'six'
        ? 'border-amber-400/50 bg-amber-950/90 text-amber-100'
        : 'border-emerald-400/50 bg-emerald-950/90 text-emerald-100';

  const Icon = toast.kind === 'prediction' ? Trophy : Flame;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`animate-slide-in fixed bottom-5 right-4 z-40 flex max-w-xs items-start gap-2.5 rounded-2xl border p-3 shadow-2xl backdrop-blur-md ${tone}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-xs">
        <div className="font-extrabold tracking-wide">{toast.title}</div>
        <div className="mt-0.5 opacity-90">{toast.body}</div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="rounded p-0.5 opacity-70 hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
