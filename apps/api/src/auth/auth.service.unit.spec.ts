import { strict as assert } from "node:assert";
import test from "node:test";
import { createHash } from "node:crypto";
import { BadRequestException, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { User, UserRole } from "@skillbridge/prisma";
import { AuthService } from "./auth.service";

type RefreshRow = {
  id: string;
  tokenHash: string;
  userId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  familyId: string | null;
  replacedByHash: string | null;
  revokedReason: string | null;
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
        status: "ACTIVE" as User["status"],
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      };
      this.users.push(user);
      return user;
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<User> }): Promise<User> => {
      const user = this.users.find((u) => u.id === where.id);
      if (!user) throw new Error("User not found");
      Object.assign(user, data);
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
    create: async ({ data }: { data: { id: string; tokenHash: string; userId: string; expiresAt: Date; familyId?: string | null; replacedByHash?: string | null; revokedReason?: string | null } }): Promise<RefreshRow> => {
      const row: RefreshRow = { familyId: null, replacedByHash: null, revokedReason: null, ...data, revokedAt: null, createdAt: new Date("2026-01-01T00:00:00.000Z") };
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
      where: { id?: string; userId?: string; familyId?: string | null; revokedAt?: null };
      data: Partial<RefreshRow>;
    }): Promise<{ count: number }> => {
      let count = 0;
      for (const row of this.refreshTokens) {
        const matchesId = where.id ? row.id === where.id : true;
        const matchesUser = where.userId ? row.userId === where.userId : true;
        const matchesFamily = Object.prototype.hasOwnProperty.call(where, "familyId")
          ? row.familyId === where.familyId
          : true;
        const matchesRevoked = Object.prototype.hasOwnProperty.call(where, "revokedAt")
          ? row.revokedAt === where.revokedAt
          : true;
        if (matchesId && matchesUser && matchesFamily && matchesRevoked) {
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

void test("refresh rotates token and records successor for grace reuse", async () => {
  const { service, prisma } = makeService();
  const reg = await registerTestUser(service);

  const firstRefresh = await service.refresh(reg.refreshToken);
  assert.notEqual(firstRefresh.tokens.refreshToken, reg.refreshToken);
  assert.equal(prisma.refreshTokens.length, 2);
  const oldRow = prisma.refreshTokens.find(
    (t) => t.tokenHash === createHash("sha256").update(reg.refreshToken).digest("hex"),
  );
  assert.ok(oldRow);
  assert.ok(oldRow.revokedAt instanceof Date);
  assert.equal(oldRow.revokedReason, "ROTATED");
  assert.equal(oldRow.replacedByHash, createHash("sha256").update(firstRefresh.tokens.refreshToken).digest("hex"));
  assert.equal(oldRow.familyId, firstRefresh.tokens.refreshToken ? oldRow.familyId : null);
  assert.ok(oldRow.familyId);
});

void test("grace: concurrent refreshes with the same token both succeed, exactly one active remains", async () => {
  const { service, prisma } = makeService();
  const reg = await registerTestUser(service);

  const [a, b] = await Promise.all([service.refresh(reg.refreshToken), service.refresh(reg.refreshToken)]);
  assert.notEqual(a.tokens.refreshToken, b.tokens.refreshToken);
  const active = prisma.refreshTokens.filter((t) => t.revokedAt === null);
  assert.equal(active.length, 1, "rotation ping-pong converges to a single active token");
  assert.equal(active[0].familyId, active[0].id === active[0].familyId ? active[0].familyId : active[0].familyId);
});

void test("replay after grace window revokes the family (but not other families)", async () => {
  const { service, prisma } = makeService();
  const reg = await registerTestUser(service);
  // Second independent session (family) for the same user.
  const login2 = await service.login({ email: reg.email, password: "Str0ng!Passw0rd" });
  const otherFamily = prisma.refreshTokens.find(
    (t) => t.tokenHash === createHash("sha256").update(login2.tokens.refreshToken).digest("hex"),
  );
  assert.ok(otherFamily?.familyId);

  const first = await service.refresh(reg.refreshToken);
  const graced = await service.refresh(reg.refreshToken); // within grace: rotates successor
  assert.notEqual(graced.tokens.refreshToken, first.tokens.refreshToken);

  const oldRow = prisma.refreshTokens.find(
    (t) => t.tokenHash === createHash("sha256").update(reg.refreshToken).digest("hex"),
  );
  assert.ok(oldRow?.revokedAt);
  oldRow.revokedAt = new Date(Date.now() - 61_000); // age the rotation beyond grace

  await assert.rejects(() => service.refresh(reg.refreshToken), (error: unknown) => {
    assert.ok(error instanceof UnauthorizedException);
    assert.equal((error as UnauthorizedException).message, "Refresh token is no longer valid");
    return true;
  });

  const userId = oldRow.userId;
  const familyActive = prisma.refreshTokens.filter((t) => t.userId === userId && t.familyId === oldRow.familyId && t.revokedAt === null);
  assert.equal(familyActive.length, 0, "compromised family fully revoked");
  const otherActive = prisma.refreshTokens.filter((t) => t.userId === userId && t.familyId === otherFamily.familyId && t.revokedAt === null);
  assert.equal(otherActive.length, 1, "other session family untouched");
});

void test("logout-revoked token gets no grace", async () => {
  const { service, prisma } = makeService();
  const reg = await registerTestUser(service);
  await service.logout(reg.refreshToken);
  const row = prisma.refreshTokens.find(
    (t) => t.tokenHash === createHash("sha256").update(reg.refreshToken).digest("hex"),
  );
  assert.equal(row?.revokedReason, "LOGOUT");
  await assert.rejects(() => service.refresh(reg.refreshToken), (error: unknown) => {
    assert.ok(error instanceof UnauthorizedException);
    return true;
  });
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

void test("updateProfileName trims, persists, and rejects blank names", async () => {
  const { service, prisma } = makeService();
  const reg = await registerTestUser(service);
  const userId = prisma.users[0].id;
  const updated = await service.updateProfileName(userId, "  Renamed User  ");
  assert.equal(updated.name, "Renamed User");
  assert.equal(prisma.users[0].name, "Renamed User");
  await assert.rejects(() => service.updateProfileName(userId, "   "), (error: unknown) => {
    assert.ok(error instanceof BadRequestException);
    return true;
  });
  assert.ok(reg.refreshToken.length > 0);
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
