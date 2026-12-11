import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

/**
 * SEC-01 route inventory: every mutating HTTP route must be guarded
 * (class- or method-level @UseGuards(JwtAuthGuard...)) or explicitly
 * @Public(). Signature-verified payment webhooks are the only allowlisted
 * exceptions (authentication is cryptographic, enforced in the service).
 * This is a source-scan guardrail complementing the HTTP authorization
 * integration suites — it fails when a new mutating route ships unguarded.
 */

const ALLOWLIST: Array<{ file: string; route: string; reason: string }> = [
  { file: "payments.controller.ts", route: 'webhooks/:provider', reason: "provider signature verified in handleWebhook" },
  { file: "payments.controller.ts", route: "sslcommerz/success", reason: "provider callback, signature/session verified in service" },
  { file: "payments.controller.ts", route: "sslcommerz/fail", reason: "provider callback, signature/session verified in service" },
  { file: "payments.controller.ts", route: "sslcommerz/cancel", reason: "provider callback, signature/session verified in service" },
];

function controllerFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...controllerFiles(full));
    else if (entry.endsWith(".controller.ts")) out.push(full);
  }
  return out;
}

type Violation = { file: string; line: number; route: string };

function scanFile(filePath: string, fileName: string): Violation[] {
  const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  const controllerIdx = lines.findIndex((l) => l.includes("@Controller("));
  const classGuarded = lines.slice(0, controllerIdx === -1 ? 0 : controllerIdx).some((l) => l.includes("@UseGuards("));
  const violations: Violation[] = [];
  const mutating = /@(Post|Patch|Put|Delete)\(/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = line.match(mutating);
    if (!m) continue;
    const routeMatch = line.match(/@(?:Post|Patch|Put|Delete)\((?:\s*"([^"]*)")?/);
    const route = routeMatch?.[1] ?? "";

    // Gather the decorator block: this line plus contiguous preceding decorator lines.
    let block = line;
    for (let j = i - 1; j >= 0 && j >= i - 8; j--) {
      const prev = lines[j].trim();
      if (prev.startsWith("@")) block = `${prev} ${block}`;
      else break;
    }
    const guarded = classGuarded || block.includes("@UseGuards(") || block.includes("@Public()");
    if (guarded) continue;
    if (ALLOWLIST.some((a) => a.file === fileName && a.route === route)) continue;
    violations.push({ file: fileName, line: i + 1, route: `${m[1]} ${route}`.trim() });
  }
  return violations;
}

void test("SEC-01: every mutating route is guarded or explicitly public/allowlisted", () => {
  const srcDir = join(__dirname, "..");
  const files = controllerFiles(srcDir);
  assert.ok(files.length >= 20, `expected many controllers, scanned ${files.length}`);
  const violations = files.flatMap((f) => scanFile(f, f.split(/[\\/]/).pop() as string));
  assert.deepEqual(
    violations,
    [],
    `unguarded mutating routes:\n${violations.map((v) => `  ${v.file}:${v.line} ${v.route}`).join("\n")}`,
  );
});

void test("SEC-01: inventory actually finds mutating routes (scan sanity)", () => {
  const srcDir = join(__dirname, "..");
  const files = controllerFiles(srcDir);
  let mutating = 0;
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    mutating += (text.match(/@(Post|Patch|Put|Delete)\(/g) ?? []).length;
  }
  assert.ok(mutating >= 100, `expected >=100 mutating routes, found ${mutating}`);
});
