/**
 * Framework-agnostic constants shared by the web and API applications.
 * Keep this package dependency-free so it can be consumed anywhere.
 */

export const APP = {
  name: "SkillBridge",
  tagline: "Connect with trusted professionals across Bangladesh.",
} as const;

/** Brand palette. These values mirror the design tokens in apps/web. */
export const BRAND_COLORS = {
  navy: "#14213D",
  electricBlue: "#2563EB",
  background: "#F8FAFC",
  text: "#0F172A",
} as const;

export const API_ROUTES = {
  prefix: "/api",
  health: "/health",
} as const;

export const PAGINATION = {
  defaultPage: 1,
  defaultLimit: 20,
  maxLimit: 100,
} as const;

export const HEALTH_STATUS = {
  ok: "ok",
  error: "error",
} as const;
