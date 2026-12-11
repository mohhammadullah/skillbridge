"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export type FavoriteTargetType = "SERVICE" | "PRODUCT" | "APPOINTMENT_SERVICE" | "PROVIDER" | "LOCAL_BUSINESS";

// One in-flight/list fetch per type per page load (cards on grids share it).
const cache = new Map<FavoriteTargetType, Promise<Set<string>>>();

function loadIds(type: FavoriteTargetType): Promise<Set<string>> {
  const existing = cache.get(type);
  if (existing) return existing;
  const p = (async () => {
    try {
      const res = await fetch(`/api/favorites?type=${type}&limit=50`, { cache: "no-store" });
      if (!res.ok) return new Set<string>();
      const data = (await res.json().catch(() => null)) as { items?: Array<{ targetId: string }> } | null;
      return new Set((data?.items ?? []).map((i) => i.targetId));
    } catch {
      return new Set<string>();
    }
  })();
  cache.set(type, p);
  return p;
}

export function invalidateFavoritesCache() {
  cache.clear();
}

type Props = {
  targetType: FavoriteTargetType;
  targetId: string;
  label: string;
  className?: string;
  /** Compact round icon button (on cards) vs labelled button (detail sidebars). */
  variant?: "icon" | "labeled";
};

export function FavoriteButton({ targetType, targetId, label, className, variant = "icon" }: Props) {
  const [favorited, setFavorited] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadIds(targetType).then((ids) => {
      if (!cancelled) setFavorited(ids.has(targetId));
    });
    return () => { cancelled = true; };
  }, [targetType, targetId]);

  const toggle = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/favorites/toggle", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetType, targetId }),
      });
      if (res.status === 401) {
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
        return;
      }
      const data = (await res.json().catch(() => null)) as { favorited?: boolean; message?: string } | null;
      if (!res.ok) {
        // e.g. favoriting your own listing: hide the control rather than nag.
        if (res.status === 400) setHidden(true);
        return;
      }
      if (typeof data?.favorited === "boolean") {
        setFavorited(data.favorited);
        cache.delete(targetType);
      }
    } catch {
      /* keep current state on network error */
    } finally {
      setBusy(false);
    }
  };

  if (hidden) return null;

  const heart = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill={favorited ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20.7C6.4 16.9 3 13.6 3 9.9 3 7.2 5 5 7.6 5c1.7 0 3.4 1 4.4 2.4C13 6 14.7 5 16.4 5 19 5 21 7.2 21 9.9c0 3.7-3.4 7-9 10.8z" />
    </svg>
  );

  if (variant === "labeled") {
    return (
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={busy || favorited === null}
        aria-pressed={favorited ?? false}
        aria-label={favorited ? `Remove ${label} from saved items` : `Save ${label}`}
        className={cn(
          "inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60",
          favorited ? "border-red-200 bg-red-50 text-red-600" : "border-border bg-white text-navy hover:bg-muted",
          className,
        )}
      >
        {heart}
        {favorited ? "Saved" : "Save"}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      disabled={busy || favorited === null}
      aria-pressed={favorited ?? false}
      aria-label={favorited ? `Remove ${label} from saved items` : `Save ${label}`}
      className={cn(
        "inline-flex h-10 w-10 items-center justify-center rounded-full border shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60",
        favorited ? "border-red-200 bg-red-50 text-red-600" : "border-border bg-white/95 text-navy hover:bg-muted",
        className,
      )}
    >
      {heart}
    </button>
  );
}
