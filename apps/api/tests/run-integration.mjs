/* eslint-env node */
/* global process, console */
import { readdirSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const testsDir = path.resolve("tests");
const repoRoot = path.resolve(testsDir, "..", "..", "..");
const files = readdirSync(testsDir)
  .filter((f) => f.endsWith(".integration.test.mjs"))
  .sort();

if (files.length === 0) {
  console.error("No integration test files found.");
  process.exit(1);
}

let failed = 0;
for (const file of files) {
  const full = path.join(testsDir, file);
  console.log(`\n=== RUN ${file} ===`);
  const result = spawnSync(process.execPath, [full], {
    stdio: "inherit",
    cwd: repoRoot,
    env: process.env,
  });
  if (result.status !== 0) {
    failed += 1;
    console.error(`=== FAIL ${file} (exit ${result.status ?? "unknown"}) ===`);
  } else {
    console.log(`=== PASS ${file} ===`);
  }
}

console.log(`\nIntegration tests: ${files.length - failed}/${files.length} passed`);
process.exit(failed === 0 ? 0 : 1);
