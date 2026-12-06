import { apiRequest } from "@/lib/api/client";
import type { AuthMessageResponse, AuthSessionResponse, AuthUser, PublicUserRole } from "./types";

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  role: PublicUserRole;
}

export interface LoginInput {
  email: string;
  password: string;
}

export async function register(input: RegisterInput): Promise<AuthUser> {
  const response = await apiRequest<AuthSessionResponse>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return response.user;
}

export async function login(input: LoginInput): Promise<AuthUser> {
  const response = await apiRequest<AuthSessionResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return response.user;
}

export async function logout(): Promise<void> {
  await apiRequest<AuthMessageResponse>("/api/auth/logout", { method: "POST" });
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    const response = await apiRequest<AuthSessionResponse>("/api/auth/me", { method: "GET" });
    return response.user;
  } catch (error) {
    if (error && typeof error === "object" && "statusCode" in error) {
      const status = (error as { statusCode?: unknown }).statusCode;
      if (status === 401) {
        return null;
      }
    }
    throw error;
  }
}
