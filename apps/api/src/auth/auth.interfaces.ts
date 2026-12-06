import type { UserRole } from "@skillbridge/prisma";

export interface JwtAccessPayload {
  sub: string;
  email: string;
  role: UserRole;
  typ: "access";
}

export interface JwtRefreshPayload {
  sub: string;
  tokenId: string;
  typ: "refresh";
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  accessTokenExpiresInSeconds: number;
}
