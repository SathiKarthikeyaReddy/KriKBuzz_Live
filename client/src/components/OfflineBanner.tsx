import { WifiOff } from 'lucide-react';

interface OfflineBannerProps {
  lastCachedAt: string | null;
}

export function OfflineBanner({ lastCachedAt }: OfflineBannerProps) {
  return (
    <div
      role="alert"
      className="mb-3 flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
      <span>
        You are offline. Viewing the cached live scorecard
        {lastCachedAt ? ` (saved ${new Date(lastCachedAt).toLocaleTimeString()})` : ''}. We will
        automatically sync missed balls when you reconnect.
      </span>
    </div>
  );
}
