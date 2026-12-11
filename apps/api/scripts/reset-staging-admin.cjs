/* Temporary staging-only helper (acceptance gate): resets the synthetic
 * staging admin password from ADMIN_RESET_PW env. Prints status only.
 * Removed from the branch after use; never run against production. */
const { PrismaClient } = require("@skillbridge/prisma");
const argon2 = require("argon2");

(async () => {
  const password = process.env.ADMIN_RESET_PW || "";
  if (password.length < 12) {
    console.log("RESET_SKIPPED_NO_PW");
    return;
  }
  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { email: "staging-admin@skillbridge.test" } });
    if (!user) {
      console.log("RESET_NOADMIN");
      return;
    }
    const hash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456 });
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: hash } });
    console.log("RESET_OK role=" + user.role);
  } finally {
    await prisma.$disconnect();
  }
})().catch((e) => {
  console.log("RESET_ERR code=" + ((e && e.code) || "unknown"));
  process.exitCode = 1;
});
