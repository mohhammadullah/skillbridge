/* Temporary staging-only helper (Phase 7 acceptance gate, operator-authorized):
 * with ADMIN_RESET_PW set, resets the synthetic staging admin password from env;
 * without it, clears the password to an unknown random hash. Either way it
 * revokes all of that user's refresh tokens (session invalidation).
 * Role-guarded: refuses unless the target account is ADMIN. Prints status only.
 * Removed from the branch after use; never run against production. */
const { PrismaClient } = require("@skillbridge/prisma");
const argon2 = require("argon2");

const crypto = require("crypto");

(async () => {
  const password = process.env.ADMIN_RESET_PW || "";
  const hasPw = password.length >= 12;
  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { email: "staging-admin@skillbridge.test" } });
    if (!user || user.role !== "ADMIN") {
      console.log("RESET_NOADMIN");
      return;
    }
    // No env password => clear mode: replace hash with a hash of random bytes
    // generated in-process and never printed, restoring the effectively-cleared
    // (unknown-password) state and revoking all refresh tokens.
    const effective = hasPw ? password : crypto.randomBytes(32).toString("base64");
    const hash = await argon2.hash(effective, { type: argon2.argon2id, memoryCost: 19456 });
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash: hash } }),
      prisma.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    console.log((hasPw ? "RESET_OK" : "CLEAR_OK") + " role=" + user.role);
  } finally {
    await prisma.$disconnect();
  }
})().catch((e) => {
  console.log("RESET_ERR code=" + ((e && e.code) || "unknown"));
  process.exitCode = 1;
});
