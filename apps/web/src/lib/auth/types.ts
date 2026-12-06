export const USER_ROLES = ["CUSTOMER", "FREELANCER", "ADMIN"] as const;

export type UserRole = (typeof USER_ROLES)[number];

export type PublicUserRole = Extract<UserRole, "CUSTOMER" | "FREELANCER">;

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionResponse {
  user: AuthUser;
}

export interface AuthMessageResponse {
  ok: true;
}

export interface ApiErrorPayload {
  message?: string | string[];
  error?: string;
  statusCode?: number;
}
