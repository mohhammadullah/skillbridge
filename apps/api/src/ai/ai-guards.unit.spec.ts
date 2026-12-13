import { strict as assert } from "node:assert";
import test from "node:test";
import { estimateTokens, parseJsonText, scrubPii, sanitizeSupportAnswer, trimChatHistory, validateDraftText, validateRecommendations, validateSearchFilters } from "./ai-guards";

void test("scrubPii removes emails and Bangladeshi mobile numbers, keeps ordinary text", () => {
  const { text, removedCount } = scrubPii("Contact me at shown@example.com or 01712345678 about the logo job.");
  assert.equal(text.includes("shown@example.com"), false);
  assert.equal(text.includes("01712345678"), false);
  assert.equal(text.includes("logo job"), true);
  assert.ok(removedCount >= 2);
  const clean = scrubPii("I will deliver the logo in 3 days for 5000 taka.");
  assert.equal(clean.removedCount, 0);
  assert.equal(clean.text.includes("logo"), true);
});

void test("validateRecommendations drops unknown/duplicate ids and caps reasons", () => {
  const candidates = new Set(["a", "b", "c"]);
  const out = validateRecommendations(
    {
      items: [
        { id: "b", reason: "  Same category.  " },
        { id: "invented-id", reason: "ignore me" },
        { id: "b", reason: "duplicate" },
        { id: "a", reason: "x".repeat(500) },
        { id: 42, reason: "bad type" },
        "nonsense",
      ],
    },
    candidates,
    6,
  );
  assert.deepEqual(out.map((o) => o.id), ["b", "a"]);
  assert.equal(out[0].reason, "Same category.");
  assert.ok(out[1].reason.length <= 200);
});

void test("validateRecommendations returns [] for unparseable shapes", () => {
  assert.deepEqual(validateRecommendations(null, new Set(["a"]), 6), []);
  assert.deepEqual(validateRecommendations({ items: "nope" }, new Set(["a"]), 6), []);
  assert.equal(parseJsonText("{not json"), null);
});

void test("validateSearchFilters keeps known values and drops hallucinated ones", () => {
  const ctx = { categorySlugs: new Set(["web-development", "design"]), cities: new Set(["Dhaka", "Chattogram"]) };
  const { filters, dropped } = validateSearchFilters(
    { q: " logo design ", category: "Web-Development", city: "dhaka", type: "DIGITAL", deliveryMode: "REMOTE", minPriceCents: 500000, maxPriceCents: 2000000 },
    ctx,
  );
  assert.deepEqual(filters, { q: "logo design", category: "web-development", city: "Dhaka", type: "DIGITAL", deliveryMode: "REMOTE", minPriceCents: 500000, maxPriceCents: 2000000 });
  assert.deepEqual(dropped, []);

  const bad = validateSearchFilters(
    { category: "underwater-basket-weaving", city: "Atlantis", type: "TELEPORT", deliveryMode: "PIGEON", minPriceCents: -5, maxPriceCents: 1.5 },
    ctx,
  );
  assert.deepEqual(bad.filters, {});
  assert.ok(bad.dropped.includes("category") && bad.dropped.includes("city") && bad.dropped.includes("type"));
});

void test("validateSearchFilters drops inverted price ranges", () => {
  const { filters, dropped } = validateSearchFilters({ minPriceCents: 9000, maxPriceCents: 1000 }, { categorySlugs: new Set(), cities: new Set() });
  assert.equal(filters.minPriceCents, undefined);
  assert.equal(filters.maxPriceCents, undefined);
  assert.ok(dropped.includes("priceRange"));
});

void test("validateDraftText unwraps fences and caps length", () => {
  assert.equal(validateDraftText("```text\nHello world\n```"), "Hello world");
  assert.equal(validateDraftText("  padded text  "), "padded text");
  assert.ok(validateDraftText("x".repeat(9000)).length <= 4000);
});

void test("trimChatHistory drops oldest messages until the token estimate fits", () => {
  const msgs = [
    { role: "user" as const, content: "a".repeat(400) },
    { role: "assistant" as const, content: "b".repeat(400) },
    { role: "user" as const, content: "c".repeat(40) },
  ];
  assert.equal(estimateTokens("abcd"), 1);
  const trimmed = trimChatHistory(msgs, 120);
  assert.equal(trimmed.length, 2);
  assert.equal(trimmed[0].content.startsWith("b"), true);
  // Input never mutated, and at least the newest message always remains.
  assert.equal(msgs.length, 3);
  assert.equal(trimChatHistory(msgs, 1).length, 1);
});

void test("sanitizeSupportAnswer redacts email-shaped strings", () => {
  const out = sanitizeSupportAnswer("Reach someone at person@example.com for details.");
  assert.equal(out.includes("person@example.com"), false);
  assert.ok(out.includes("[redacted]"));
});
