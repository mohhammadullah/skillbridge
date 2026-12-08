import * as argon2 from "argon2";
import { PrismaClient, UserRole } from "@skillbridge/prisma";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

async function hashPassword(password: string): Promise<string> {
  // Must match AuthService hashing config.
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

async function main(): Promise<void> {
  const email = requireEnv("ADMIN_BOOTSTRAP_EMAIL").toLowerCase();
  const name = requireEnv("ADMIN_BOOTSTRAP_NAME");
  const password = requireEnv("ADMIN_BOOTSTRAP_PASSWORD");

  if (password.length < 8) {
    throw new Error("ADMIN_BOOTSTRAP_PASSWORD must be at least 8 characters.");
  }

  const prisma = new PrismaClient();
  try {
    const result = await prisma.$transaction(async (tx) => {
      const existingAdmin = await tx.user.findFirst({
        where: { role: UserRole.ADMIN },
        select: { id: true },
      });
      if (existingAdmin) {
        return { status: "admin_exists" as const };
      }

      const existingByEmail = await tx.user.findUnique({
        where: { email },
        select: { id: true, role: true },
      });
      if (existingByEmail) {
        return { status: "email_exists" as const, role: existingByEmail.role };
      }

      const passwordHash = await hashPassword(password);
      await tx.user.create({
        data: {
          email,
          name,
          passwordHash,
          role: UserRole.ADMIN,
        },
        select: { id: true },
      });

      return { status: "created" as const };
    });

    if (result.status === "admin_exists") {
      console.error("ABORTED: An ADMIN account already exists. No changes were made.");
      process.exitCode = 1;
      return;
    }
    if (result.status === "email_exists") {
      console.error(`ABORTED: The target email already exists with role ${result.role}. No changes were made.`);
      process.exitCode = 1;
      return;
    }

    console.log("OK: ADMIN account created successfully.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown error";
  console.error(`ABORTED: ${message}`);
  process.exit(1);
});
