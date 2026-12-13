import { HttpException, HttpStatus } from "@nestjs/common";

/**
 * Phase 9 (LAUNCH-01/G1): API-layer auth throttling.
 *
 * The web BFF already rate-limits login/register per IP, but the API itself
 * is publicly reachable, so brute-force/credential-stuffing protection must
 * also live here. Design: count FAILED logins per (IP, email) — legitimate
 * sign-ins are never throttled, and a success clears the counter. Register
 * attempts are counted per IP regardless of outcome. State is in-memory per
 * process (single-instance deployment; limits are a slowing control, not a
 * correctness boundary — same trade-off as the web BFF limiter).
 */
export interface AuthRateLimitConfig {
  loginMaxFailures: number;
  loginWindowMs: number;
  registerIpLimit: number;
  registerWindowMs: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(Math.floor(n), max);
}

export function readAuthRateLimitConfig(env: NodeJS.ProcessEnv = process.env): AuthRateLimitConfig {
  return {
    loginMaxFailures: parsePositiveInt(env.AUTH_LOGIN_MAX_FAILURES, 10, 1000),
    loginWindowMs: parsePositiveInt(env.AUTH_LOGIN_WINDOW_MS, 15 * 60 * 1000, 24 * 60 * 60 * 1000),
    registerIpLimit: parsePositiveInt(env.AUTH_REGISTER_IP_LIMIT, 20, 10000),
    registerWindowMs: parsePositiveInt(env.AUTH_REGISTER_WINDOW_MS, 60 * 60 * 1000, 24 * 60 * 60 * 1000),
  };
}

function prune(timestamps: number[], windowMs: number, now: number): number[] {
  const cutoff = now - windowMs;
  return timestamps.filter((t) => t > cutoff);
}

export class AuthAttemptLimiter {
  private readonly loginFailures = new Map<string, number[]>();
  private readonly registerAttempts = new Map<string, number[]>();

  public constructor(private readonly config: AuthRateLimitConfig) {}

  public assertLoginAllowed(ip: string, email: string, now: number = Date.now()): void {
    if (this.config.loginMaxFailures <= 0) return;
    const key = `${ip}|${email.toLowerCase()}`;
    const recent = prune(this.loginFailures.get(key) ?? [], this.config.loginWindowMs, now);
    if (recent.length === 0) this.loginFailures.delete(key);
    else this.loginFailures.set(key, recent);
    if (recent.length >= this.config.loginMaxFailures) {
      throw new HttpException("Too many failed sign-in attempts. Please try again later.", HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  public recordLoginFailure(ip: string, email: string, now: number = Date.now()): void {
    const key = `${ip}|${email.toLowerCase()}`;
    const recent = prune(this.loginFailures.get(key) ?? [], this.config.loginWindowMs, now);
    recent.push(now);
    this.loginFailures.set(key, recent);
  }

  public clearLoginFailures(ip: string, email: string): void {
    this.loginFailures.delete(`${ip}|${email.toLowerCase()}`);
  }

  public assertRegisterAllowed(ip: string, now: number = Date.now()): void {
    if (this.config.registerIpLimit <= 0) return;
    const recent = prune(this.registerAttempts.get(ip) ?? [], this.config.registerWindowMs, now);
    if (recent.length === 0) this.registerAttempts.delete(ip);
    else this.registerAttempts.set(ip, recent);
    if (recent.length >= this.config.registerIpLimit) {
      throw new HttpException("Too many registration attempts. Please try again later.", HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  public recordRegisterAttempt(ip: string, now: number = Date.now()): void {
    const recent = prune(this.registerAttempts.get(ip) ?? [], this.config.registerWindowMs, now);
    recent.push(now);
    this.registerAttempts.set(ip, recent);
  }

  /** Test hook: drop all in-memory state. */
  public resetAll(): void {
    this.loginFailures.clear();
    this.registerAttempts.clear();
  }
}

/** Process-wide limiter configured from env at import time (restart to change). */
export const authAttemptLimiter = new AuthAttemptLimiter(readAuthRateLimitConfig());
