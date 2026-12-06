import { createHash, randomUUID } from "node:crypto";
import {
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
import { Prisma, UserRole } from "@skillbridge/prisma";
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

  public async register(dto: RegisterDto): Promise<{ user: User; tokens: AuthTokens }> {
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

  public async login(dto: LoginDto): Promise<{ user: User; tokens: AuthTokens }> {
    const email = this.normalizeEmail(dto.email);
    const user = await this.prisma.user.findUnique({ where: { email } });

    // Always perform a password comparison path to reduce user-enumeration timing
    // differences. The dummy hash is a valid argon2id hash.
    const passwordHash =
      user?.passwordHash ??
      "$argon2id$v=19$m=65536,t=3,p=4$c2tpbGxicmlkZ2UtZHVtbXk$4P8d8wM9vM7lG7xQ8u2o2mWwJkP4K9xvWq2v1oYyY2M";
    const passwordValid = await this.verifyPassword(passwordHash, dto.password);

    if (!user || !passwordValid) {
      throw new UnauthorizedException("Invalid email or password");
    }

    const tokens = await this.issueTokens(user);
    return { user, tokens };
  }

  public async refresh(refreshToken: string): Promise<{ user: User; tokens: AuthTokens }> {
    const payload = await this.verifyRefreshToken(refreshToken);
    const tokenHash = this.hashToken(refreshToken);

    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!storedToken || storedToken.userId !== payload.sub) {
      throw new UnauthorizedException("Refresh token is invalid");
    }

    if (storedToken.revokedAt) {
      // Reuse of a revoked refresh token indicates possible theft. Revoke all
      // active tokens for this user to contain the blast radius.
      this.logger.warn(`Revoked refresh token reuse detected for user ${storedToken.userId}`);
      await this.prisma.refreshToken.updateMany({
        where: { userId: storedToken.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException("Refresh token is no longer valid");
    }

    if (storedToken.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException("Refresh token has expired");
    }

    const newTokens = await this.rotateRefreshToken(storedToken.id, storedToken.user);
    return { user: storedToken.user, tokens: newTokens };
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
        data: { revokedAt: new Date() },
      });
    }
  }

  public async getAuthenticatedUser(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException("User no longer exists");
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
    oldTokenId: string,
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

    // Revoke old token and persist the replacement atomically.
    await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.refreshToken.updateMany({
        where: { id: oldTokenId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      if (revoked.count !== 1) {
        throw new UnauthorizedException("Refresh token is no longer valid");
      }

      await tx.refreshToken.create({
        data: {
          id: tokenId,
          tokenHash: this.hashToken(refreshToken),
          userId: user.id,
          expiresAt: refreshExpiresAt,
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
