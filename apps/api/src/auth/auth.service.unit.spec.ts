import { strict as assert } from "node:assert";
import test from "node:test";
import { createHash } from "node:crypto";
import { UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { User, UserRole } from "@skillbridge/prisma";
import { AuthService } from "./auth.service";

type RefreshRow = {
  id: string;
  tokenHash: string;
  userId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
};

class FakePrismaService {
  public readonly users: User[] = [];
  public readonly refreshTokens: RefreshRow[] = [];

  public user = {
    create: async ({ data }: { data: { email: string; name: string | null; passwordHash: string; role: UserRole } }): Promise<User> => {
      const existing = this.users.find((u) => u.email === data.email);
      if (existing) {
        const err = new Error("Unique constraint failed") as Error & { code: string };
        err.code = "P2002";
        throw err;
      }
      const user: User = {
        id: `user-${this.users.length + 1}`,
        email: data.email,
        name: data.name,
        passwordHash: data.passwordHash,
        role: data.role,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      };
      this.users.push(user);
      return user;
    },
    findUnique: async ({ where }: { where: { id?: string; email?: string } }): Promise<User | null> => {
      if (where.id) {
        return this.users.find((u) => u.id === where.id) ?? null;
      }
      if (where.email) {
        return this.users.find((u) => u.email === where.email) ?? null;
      }
      return null;
    },
  };

  public refreshToken = {
    create: async ({ data }: { data: { id: string; tokenHash: string; userId: string; expiresAt: Date } }): Promise<RefreshRow> => {
      const row: RefreshRow = { ...data, revokedAt: null, createdAt: new Date("2026-01-01T00:00:00.000Z") };
      this.refreshTokens.push(row);
      return row;
    },
    findUnique: async ({
      where,
      include,
    }: {
      where: { tokenHash?: string; id?: string };
      include?: { user?: boolean };
    }): Promise<(RefreshRow & { user?: User }) | null> => {
      const row = this.refreshTokens.find((t) =>
        where.tokenHash ? t.tokenHash === where.tokenHash : t.id === where.id,
      );
      if (!row) {
        return null;
      }
      if (include?.user) {
        const user = this.users.find((u) => u.id === row.userId);
        return { ...row, user: user ?? undefined };
      }
      return { ...row };
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<RefreshRow> }): Promise<RefreshRow> => {
      const row = this.refreshTokens.find((t) => t.id === where.id);
      if (!row) {
        throw new Error("Refresh token not found");
      }
      Object.assign(row, data);
      return { ...row };
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: { id?: string; userId?: string; revokedAt?: null };
      data: { revokedAt: Date };
    }): Promise<{ count: number }> => {
      let count = 0;
      for (const row of this.refreshTokens) {
        const matchesId = where.id ? row.id === where.id : true;
        const matchesUser = where.userId ? row.userId === where.userId : true;
        const matchesRevoked = Object.prototype.hasOwnProperty.call(where, "revokedAt")
          ? row.revokedAt === where.revokedAt
          : true;
        if (matchesId && matchesUser && matchesRevoked) {
          Object.assign(row, data);
          count += 1;
        }
      }
      return { count };
    },
  };

  public async $transaction<T>(fn: (tx: FakePrismaService) => Promise<T>): Promise<T> {
    return fn(this);
  }
}

class FakeConfigService {
  private readonly values: Record<string, string> = {
    JWT_ACCESS_SECRET: "test-access-secret-0123456789abcdef",
    JWT_REFRESH_SECRET: "test-refresh-secret-fedcba9876543210",
    JWT_ACCESS_EXPIRES_IN: "15m",
    JWT_REFRESH_EXPIRES_IN: "7d",
  };

  public get<T = string>(key: string): T | undefined {
    return this.values[key] as T | undefined;
  }
}

function makeService(): { service: AuthService; prisma: FakePrismaService; jwt: JwtService } {
  const prisma = new FakePrismaService();
  const jwt = new JwtService();
  const config = new FakeConfigService();
  const service = new AuthService(
    prisma as unknown as ConstructorParameters<typeof AuthService>[0],
    jwt as unknown as ConstructorParameters<typeof AuthService>[1],
    config as unknown as ConstructorParameters<typeof AuthService>[2],
  );
  return { service, prisma, jwt };
}

async function registerTestUser(service: AuthService): Promise<{
  accessToken: string;
  refreshToken: string;
  email: string;
}> {
  const result = await service.register({
    email: "refresh.test@example.com",
    password: "Str0ng!Passw0rd",
    name: "Refresh Test",
  });
  return {
    accessToken: result.tokens.accessToken,
    refreshToken: result.tokens.refreshToken,
    email: result.user.email,
  };
}

void test("refresh issues a new token pair for a valid refresh token", async () => {
  const { service } = makeService();
  const reg = await registerTestUser(service);

  const refreshed = await service.refresh(reg.refreshToken);

  assert.equal(refreshed.user.email, reg.email);
  assert.equal(typeof refreshed.tokens.accessToken, "string");
  assert.equal(typeof refreshed.tokens.refreshToken, "string");
  assert.notEqual(refreshed.tokens.refreshToken, reg.refreshToken);
  assert.equal(refreshed.tokens.tokenType, "Bearer");
  assert.equal(refreshed.tokens.accessTokenExpiresInSeconds, 900);
});

void test("refresh rotates token and rejects reuse of the previous token", async () => {
  const { service, prisma } = makeService();
  const reg = await registerTestUser(service);

  const firstRefresh = await service.refresh(reg.refreshToken);
  // Old token was rotated (revoked) and replaced.
  assert.notEqual(firstRefresh.tokens.refreshToken, reg.refreshToken);
  assert.equal(prisma.refreshTokens.length, 2);
  const oldRow = prisma.refreshTokens.find(
    (t) => t.tokenHash === createHash("sha256").update(reg.refreshToken).digest("hex"),
  );
  assert.ok(oldRow);
  assert.ok(oldRow.revokedAt instanceof Date);

  // Reuse of rotated token is rejected and active tokens are revoked.
  await assert.rejects(() => service.refresh(reg.refreshToken), (error: unknown) => {
    assert.ok(error instanceof UnauthorizedException);
    return true;
  });

  const activeTokens = prisma.refreshTokens.filter((t) => t.revokedAt === null);
  assert.equal(activeTokens.length, 0);
});

void test("refresh rejects an invalid token", async () => {
  const { service } = makeService();
  await registerTestUser(service);

  await assert.rejects(() => service.refresh("not-a-jwt"), (error: unknown) => {
    assert.ok(error instanceof UnauthorizedException);
    assert.equal((error as UnauthorizedException).message, "Invalid or expired refresh token");
    return true;
  });
});

void test("refresh rejects an access token used as a refresh token", async () => {
  const { service } = makeService();
  const reg = await registerTestUser(service);

  await assert.rejects(() => service.refresh(reg.accessToken), (error: unknown) => {
    assert.ok(error instanceof UnauthorizedException);
    // Signed with access secret / wrong typ, so verification fails.
    assert.equal((error as UnauthorizedException).message, "Invalid or expired refresh token");
    return true;
  });
});

void test("refresh rejects a revoked refresh token", async () => {
  const { service, prisma } = makeService();
  const reg = await registerTestUser(service);

  const row = prisma.refreshTokens.find(
    (t) => t.tokenHash === createHash("sha256").update(reg.refreshToken).digest("hex"),
  );
  assert.ok(row);
  row.revokedAt = new Date("2026-01-02T00:00:00.000Z");

  await assert.rejects(() => service.refresh(reg.refreshToken), (error: unknown) => {
    assert.ok(error instanceof UnauthorizedException);
    assert.equal((error as UnauthorizedException).message, "Refresh token is no longer valid");
    return true;
  });
});

void test("refresh rejects an expired refresh token record", async () => {
  const { service, prisma } = makeService();
  const reg = await registerTestUser(service);

  const row = prisma.refreshTokens.find(
    (t) => t.tokenHash === createHash("sha256").update(reg.refreshToken).digest("hex"),
  );
  assert.ok(row);
  row.expiresAt = new Date("2000-01-01T00:00:00.000Z");

  await assert.rejects(() => service.refresh(reg.refreshToken), (error: unknown) => {
    assert.ok(error instanceof UnauthorizedException);
    assert.equal((error as UnauthorizedException).message, "Refresh token has expired");
    return true;
  });
});
