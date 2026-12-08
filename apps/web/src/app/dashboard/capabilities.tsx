"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-provider";

export type CapabilityState = "loading" | "present" | "missing" | "unknown";

export type SellerCapability = {
  status: CapabilityState;
  profile: { id: string; displayName: string; status?: string } | null;
};

export type ProviderCapability = {
  status: CapabilityState;
  profile: { id: string; displayName?: string } | null;
};

type CapabilitiesContextValue = {
  seller: SellerCapability;
  provider: ProviderCapability;
  refresh: () => Promise<void>;
};

const defaultValue: CapabilitiesContextValue = {
  seller: { status: "loading", profile: null },
  provider: { status: "loading", profile: null },
  refresh: async () => {},
};

const CapabilitiesContext = createContext<CapabilitiesContextValue>(defaultValue);

type ProfileResult = { status: CapabilityState; profile: Record<string, unknown> | null };

const inflight = new Map<string, Promise<ProfileResult>>();

async function fetchProfile(url: string, key: string): Promise<ProfileResult> {
  const cacheKey = `${key}:${url}`;
  const existing = inflight.get(cacheKey);
  if (existing) return existing;
  const p = (async (): Promise<ProfileResult> => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (res.status === 404) return { status: "missing", profile: null };
      if (!res.ok) return { status: "unknown", profile: null };
      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (data && typeof data === "object" && typeof data.id === "string") return { status: "present", profile: data };
      return { status: "unknown", profile: null };
    } catch {
      return { status: "unknown", profile: null };
    } finally {
      inflight.delete(cacheKey);
    }
  })();
  inflight.set(cacheKey, p);
  return p;
}

function asSeller(result: ProfileResult): SellerCapability {
  if (result.status === "present" && result.profile) {
    const p = result.profile;
    return {
      status: "present",
      profile: {
        id: String(p.id),
        displayName: typeof p.displayName === "string" ? p.displayName : "Seller",
        status: typeof p.status === "string" ? p.status : undefined,
      },
    };
  }
  return { status: result.status, profile: null };
}

function asProvider(result: ProfileResult): ProviderCapability {
  if (result.status === "present" && result.profile) {
    const p = result.profile;
    return {
      status: "present",
      profile: { id: String(p.id), displayName: typeof p.displayName === "string" ? p.displayName : undefined },
    };
  }
  return { status: result.status, profile: null };
}

export function DashboardCapabilitiesProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const { user } = useAuth();
  const [seller, setSeller] = useState<SellerCapability>({ status: "loading", profile: null });
  const [provider, setProvider] = useState<ProviderCapability>({ status: "loading", profile: null });
  const userKey = `${user?.id ?? ""}:${user?.role ?? ""}`;
  const userKeyRef = useRef(userKey);
  userKeyRef.current = userKey;

  const load = useCallback(async () => {
    const key = `${user?.id ?? ""}:${user?.role ?? ""}`;
    if (user?.role !== "FREELANCER") {
      // Admin/Customer: no freelancer capability profiles to gate; keep neutral.
      setSeller({ status: "missing", profile: null });
      setProvider({ status: "missing", profile: null });
      return;
    }
    setSeller((prev) => (prev.status === "present" && userKeyRef.current === key ? prev : { status: "loading", profile: null }));
    setProvider((prev) => (prev.status === "present" && userKeyRef.current === key ? prev : { status: "loading", profile: null }));
    const [s, p] = await Promise.all([fetchProfile("/api/sellers/me", key), fetchProfile("/api/appointment-providers/me", key)]);
    // Ignore stale results after user change.
    if (userKeyRef.current !== key) return;
    setSeller(asSeller(s));
    setProvider(asProvider(p));
  }, [user?.id, user?.role]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onRefresh = () => { void load(); };
    window.addEventListener("skillbridge:capabilities-refresh", onRefresh);
    return () => window.removeEventListener("skillbridge:capabilities-refresh", onRefresh);
  }, [load]);

  const value = useMemo(() => ({ seller, provider, refresh: load }), [seller, provider, load]);
  return <CapabilitiesContext.Provider value={value}>{children}</CapabilitiesContext.Provider>;
}

export function useDashboardCapabilities(): CapabilitiesContextValue {
  return useContext(CapabilitiesContext);
}
