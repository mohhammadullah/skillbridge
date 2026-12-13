import { createHash, randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from "@nestjs/common";
// Runtime import required: NestJS uses emitDecoratorMetadata for constructor DI.
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ConfigService } from "@nestjs/config";
// Runtime import required: NestJS uses emitDecoratorMetadata for constructor DI.
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { JwtService } from "@nestjs/jwt";
import type { JwtSignOptions } from "@nestjs/jwt";
import * as argon2 from "argon2";
import { Prisma, UserRole, UserStatus } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// Runtime import required: NestJS uses emitDecoratorMetadata for constructor DI.
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
import type {
  AuthTokens,
  AuthenticatedUser,
  JwtAccessPayload,
  JwtRefreshPayload,
} from "./auth.interfaces";
import type { LoginDto } from "./dto/login.dto";
import type { RegisterDto } from "./dto/register.dto";
import { PublicRegistrationRole } from "./dto/register.dto";
import { authAttemptLimiter } from "./auth-rate-limit";

/** Previous-token grace window after rotation. Concurrent requests/tabs that
 *  still hold the just-rotated token may exchange it once for a fresh pair
 *  (rotating the successor) instead of triggering theft revocation. Replay
 *  after this window, or of LOGOUT/THEFT-revoked tokens, still revokes the
 *  whole token family. */
export const REFRESH_ROTATION_GRACE_MS = 60_000;

interface TokenConfig {
  accessSecret: string;
  refreshSecret: string;
  accessExpiresIn: JwtSignOptions["expiresIn"];
  refreshExpiresIn: JwtSignOptions["expiresIn"];
  accessExpiresInSeconds: number;
}

const DEFAULT_ACCESS_EXPIRES_IN_SECONDS = 15 * 60;
const DEFAULT_REFRESH_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  public constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  public async register(dto: RegisterDto, ip = "unknown"): Promise<{ user: User; tokens: AuthTokens }> {
    authAttemptLimiter.assertRegisterAllowed(ip);
    authAttemptLimiter.recordRegisterAttempt(ip);
    const email = this.normalizeEmail(dto.email);
    const passwordHash = await this.hashPassword(dto.password);
    const role = this.resolveRegistrationRole(dto.role);

    let user: User;
    try {
      user = await this.prisma.user.create({
        data: {
          email,
          name: dto.name?.trim() || null,
          passwordHash,
          role,
        },
      });
    } catch (error: unknown) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException("An account with this email already exists");
      }
      throw error;
    }

    const tokens = await this.issueTokens(user);
    return { user, tokens };
  }

  public async login(dto: LoginDto, ip = "unknown"): Promise<{ user: User; tokens: AuthTokens }> {
    const email = this.normalizeEmail(dto.email);
    authAttemptLimiter.assertLoginAllowed(ip, email);
    const user = await this.prisma.user.findUnique({ where: { email } });

    // Always perform a password comparison path to reduce user-enumeration timing
    // differences. The dummy hash is a valid argon2id hash.
    const passwordHash =
      user?.passwordHash ??
      "$argon2id$v=19$m=65536,t=3,p=4$c2tpbGxicmlkZ2UtZHVtbXk$4P8d8wM9vM7lG7xQ8u2o2mWwJkP4K9xvWq2v1oYyY2M";
    const passwordValid = await this.verifyPassword(passwordHash, dto.password);

    if (!user || !passwordValid) {
      authAttemptLimiter.recordLoginFailure(ip, email);
      throw new UnauthorizedException("Invalid email or password");
    }
    authAttemptLimiter.clearLoginFailures(ip, email);

    // ADM-01: suspended accounts cannot obtain new sessions (checked only
    // after password verification so suspension state is not enumerable).
    if (user.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException("Account suspended. Contact support.");
    }

    const tokens = await this.issueTokens(user);
    return { user, tokens };
  }

  public async refresh(refreshToken: string): Promise<{ user: User; tokens: AuthTokens }> {
    const payload = await this.verifyRefreshToken(refreshToken);
    const tokenHash = this.hashToken(refreshToken);

    const initial = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!initial || initial.userId !== payload.sub) {
      throw new UnauthorizedException("Refresh token is invalid");
    }

    let current: typeof initial = initial;

    const user = current.user;

    // ADM-01: suspended accounts lose all refresh sessions immediately.
    if (user.status === UserStatus.SUSPENDED) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException("Account suspended");
    }

    // Bounded hop loop: active token → rotate. Just-rotated token within the
    // grace window → follow replacedByHash to the active successor and rotate
    // that instead (concurrent-request/tab race). Anything else (logout- or
    // theft-revoked, grace expired, missing successor) → family revocation.
    for (let hop = 0; hop < 25; hop++) {
      if (current.expiresAt.getTime() <= Date.now()) {
        throw new UnauthorizedException("Refresh token has expired");
      }

      if (!current.revokedAt) {
        try {
          const tokens = await this.rotateRefreshToken(current, user);
          return { user, tokens };
        } catch (error) {
          if (!(error instanceof UnauthorizedException)) throw error;
          // Lost a concurrent rotation race: re-read and fall through to grace.
          const reread = await this.prisma.refreshToken.findUnique({
            where: { id: current.id },
            include: { user: true },
          });
          if (!reread || reread.revokedAt === null) throw error;
          current = reread;
          continue;
        }
      }

      const revokedAgeMs = Date.now() - current.revokedAt.getTime();
      const rotationRevoked = current.revokedReason === "ROTATED" || (current.revokedReason === null && Boolean(current.replacedByHash));
      const graceEligible = rotationRevoked && Boolean(current.replacedByHash) && revokedAgeMs <= REFRESH_ROTATION_GRACE_MS;

      if (!graceEligible) {
        this.logger.warn(`Revoked refresh token reuse detected for user ${current.userId}`);
        await this.revokeTokenFamily(current.userId, current.familyId);
        throw new UnauthorizedException("Refresh token is no longer valid");
      }

      const successor = await this.prisma.refreshToken.findUnique({
        where: { tokenHash: current.replacedByHash as string },
        include: { user: true },
      });

      if (!successor || successor.userId !== current.userId || successor.expiresAt.getTime() <= Date.now()) {
        this.logger.warn(`Revoked refresh token reuse detected for user ${current.userId}`);
        await this.revokeTokenFamily(current.userId, current.familyId);
        throw new UnauthorizedException("Refresh token is no longer valid");
      }

      current = successor;
    }

    // Hop budget exhausted by an unusually deep concurrent-rotation chain:
    // deny this attempt without family revocation (benign race, not theft);
    // the caller retries with the freshest token it holds.
    this.logger.warn(`Refresh grace chain too deep for user ${current.userId}`);
    throw new UnauthorizedException("Refresh token is no longer valid");
  }

  private async revokeTokenFamily(userId: string, familyId: string | null): Promise<void> {
    const now = new Date();
    if (familyId) {
      await this.prisma.refreshToken.updateMany({
        where: { userId, familyId, revokedAt: null },
        data: { revokedAt: now, revokedReason: "THEFT" },
      });
    } else {
      // Legacy token without a family: fall back to user-wide containment.
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now, revokedReason: "THEFT" },
      });
    }
  }

  public async logout(refreshToken: string): Promise<void> {
    // Verify signature/shape first so random strings do not become DB probes.
    const payload = await this.verifyRefreshToken(refreshToken);
    const tokenHash = this.hashToken(refreshToken);

    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });

    if (!storedToken || storedToken.userId !== payload.sub) {
      throw new UnauthorizedException("Refresh token is invalid");
    }

    if (!storedToken.revokedAt) {
      await this.prisma.refreshToken.update({
        where: { id: storedToken.id },
        data: { revokedAt: new Date(), revokedReason: "LOGOUT" },
      });
    }
  }

  public async updateProfileName(userId: string, name: string): Promise<User> {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new BadRequestException("Name is required");
    }
    return this.prisma.user.update({ where: { id: userId }, data: { name: trimmed } });
  }

  public async getAuthenticatedUser(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException("User no longer exists");
    }
    // ADM-01: suspension takes effect on the next authenticated API call
    // (access tokens are short-lived; this DB check is the enforcement point
    // used by BFF-served controllers).
    if (user.status === UserStatus.SUSPENDED) {
      throw new UnauthorizedException("Account suspended");
    }
    return user;
  }

  public toAuthenticatedUser(user: Pick<User, "id" | "email" | "role">): AuthenticatedUser {
    return { id: user.id, email: user.email, role: user.role };
  }

  public toUserResponse(user: User): {
    id: string;
    email: string;
    name: string | null;
    role: UserRole;
    createdAt: string;
    updatedAt: string;
  } {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  }

  private async issueTokens(user: Pick<User, "id" | "email" | "role">): Promise<AuthTokens> {
    const config = this.getTokenConfig();
    const tokenId = randomUUID();
    const refreshExpiresInSeconds = this.parseDurationSeconds(
      config.refreshExpiresIn,
      DEFAULT_REFRESH_EXPIRES_IN_SECONDS,
    );
    const refreshExpiresAt = new Date(Date.now() + refreshExpiresInSeconds * 1000);

    const accessPayload: JwtAccessPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      typ: "access",
    };
    const refreshPayload: JwtRefreshPayload = {
      sub: user.id,
      tokenId,
      typ: "refresh",
    };

    const accessToken = await this.jwtService.signAsync(accessPayload, {
      secret: config.accessSecret,
      expiresIn: config.accessExpiresIn,
    });
    const refreshToken = await this.jwtService.signAsync(refreshPayload, {
      secret: config.refreshSecret,
      expiresIn: config.refreshExpiresIn,
      jwtid: tokenId,
    });

    await this.prisma.refreshToken.create({
      data: {
        id: tokenId,
        tokenHash: this.hashToken(refreshToken),
        userId: user.id,
        expiresAt: refreshExpiresAt,
        familyId: tokenId,
      },
    });

    return {
      accessToken,
      refreshToken,
      tokenType: "Bearer",
      accessTokenExpiresInSeconds: config.accessExpiresInSeconds,
    };
  }

  private async rotateRefreshToken(
    oldToken: { id: string; familyId: string | null },
    user: Pick<User, "id" | "email" | "role">,
  ): Promise<AuthTokens> {
    const config = this.getTokenConfig();
    const tokenId = randomUUID();
    const refreshExpiresInSeconds = this.parseDurationSeconds(
      config.refreshExpiresIn,
      DEFAULT_REFRESH_EXPIRES_IN_SECONDS,
    );
    const refreshExpiresAt = new Date(Date.now() + refreshExpiresInSeconds * 1000);

    const accessPayload: JwtAccessPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      typ: "access",
    };
    const refreshPayload: JwtRefreshPayload = {
      sub: user.id,
      tokenId,
      typ: "refresh",
    };

    const accessToken = await this.jwtService.signAsync(accessPayload, {
      secret: config.accessSecret,
      expiresIn: config.accessExpiresIn,
    });
    const refreshToken = await this.jwtService.signAsync(refreshPayload, {
      secret: config.refreshSecret,
      expiresIn: config.refreshExpiresIn,
      jwtid: tokenId,
    });

    const newTokenHash = this.hashToken(refreshToken);

    // Revoke old token and persist the replacement atomically. The old row
    // records its successor hash + ROTATED reason so a concurrent caller
    // still holding the old token can be graced onto the successor instead
    // of triggering theft revocation (see refresh()).
    await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.refreshToken.updateMany({
        where: { id: oldToken.id, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: "ROTATED", replacedByHash: newTokenHash },
      });

      if (revoked.count !== 1) {
        throw new UnauthorizedException("Refresh token is no longer valid");
      }

      await tx.refreshToken.create({
        data: {
          id: tokenId,
          tokenHash: newTokenHash,
          userId: user.id,
          expiresAt: refreshExpiresAt,
          familyId: oldToken.familyId ?? oldToken.id,
        },
      });
    });

    return {
      accessToken,
      refreshToken,
      tokenType: "Bearer",
      accessTokenExpiresInSeconds: config.accessExpiresInSeconds,
    };
  }

  public async verifyAccessToken(token: string): Promise<JwtAccessPayload> {
    const config = this.getTokenConfig();
    try {
      const payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        secret: config.accessSecret,
      });
      if (payload.typ !== "access" || !payload.sub || !payload.email || !payload.role) {
        throw new UnauthorizedException("Invalid access token");
      }
      if (!Object.values(UserRole).includes(payload.role)) {
        throw new UnauthorizedException("Invalid access token");
      }
      return payload;
    } catch (error: unknown) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new UnauthorizedException("Invalid or expired access token");
    }
  }

  private async verifyRefreshToken(token: string): Promise<JwtRefreshPayload> {
    const config = this.getTokenConfig();
    try {
      const payload = await this.jwtService.verifyAsync<JwtRefreshPayload>(token, {
        secret: config.refreshSecret,
      });
      if (payload.typ !== "refresh" || !payload.sub || !payload.tokenId) {
        throw new UnauthorizedException("Invalid refresh token");
      }
      return payload;
    } catch (error: unknown) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new UnauthorizedException("Invalid or expired refresh token");
    }
  }

  private getTokenConfig(): TokenConfig {
    const accessSecret = this.configService.get<string>("JWT_ACCESS_SECRET");
    const refreshSecret = this.configService.get<string>("JWT_REFRESH_SECRET");

    if (!accessSecret || !refreshSecret) {
      throw new InternalServerErrorException("Authentication is not configured");
    }
    if (accessSecret === refreshSecret) {
      throw new InternalServerErrorException("Authentication is not configured");
    }

    const accessExpiresInRaw = this.configService.get<string>("JWT_ACCESS_EXPIRES_IN") ?? "15m";
    const refreshExpiresInRaw = this.configService.get<string>("JWT_REFRESH_EXPIRES_IN") ?? "7d";

    return {
      accessSecret,
      refreshSecret,
      accessExpiresIn: accessExpiresInRaw as JwtSignOptions["expiresIn"],
      refreshExpiresIn: refreshExpiresInRaw as JwtSignOptions["expiresIn"],
      accessExpiresInSeconds: this.parseDurationSeconds(
        accessExpiresInRaw,
        DEFAULT_ACCESS_EXPIRES_IN_SECONDS,
      ),
    };
  }

  private async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
  }

  private async verifyPassword(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch (error: unknown) {
      this.logger.warn("Password hash verification failed", error);
      return false;
    }
  }

  private hashToken(token: string): string {
    // SHA-256 is appropriate for high-entropy tokens (deterministic, indexable).
    // Raw refresh tokens are never stored.
    return createHash("sha256").update(token).digest("hex");
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private resolveRegistrationRole(role: PublicRegistrationRole | undefined): UserRole {
    if (role === undefined) {
      return UserRole.CUSTOMER;
    }

    // Defense in depth: public registration must never assign ADMIN.
    if (role === PublicRegistrationRole.CUSTOMER) {
      return UserRole.CUSTOMER;
    }
    if (role === PublicRegistrationRole.FREELANCER) {
      return UserRole.FREELANCER;
    }

    throw new ForbiddenException("This role cannot be self-assigned");
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
    );
  }

  private parseDurationSeconds(value: string | number | undefined, fallback: number): number {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      return Math.floor(value);
    }
    if (typeof value !== "string") {
      return fallback;
    }

    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      return parsed > 0 ? parsed : fallback;
    }

    const match = /^(\d+)\s*([smhd])$/i.exec(trimmed);
    if (!match) {
      return fallback;
    }

    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();
    const multipliers: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
    const multiplier = multipliers[unit];
    if (!multiplier || !Number.isFinite(amount) || amount <= 0) {
      return fallback;
    }
    return amount * multiplier;
  }
}
