import { strict as assert } from "node:assert";
import test from "node:test";
import { matchesSavedSearch, normalizeSavedSearchFilters, type AlertableService } from "./saved-searches.service";

const base: AlertableService = {
  id: "svc-1",
  title: "Professional Website Design",
  description: "Modern responsive websites for small businesses",
  type: "DIGITAL",
  deliveryMode: "REMOTE",
  priceCents: 500000,
  locationCity: "Dhaka",
  category: { slug: "web-development" },
  areas: [{ city: "Dhaka", district: "Mirpur", latitude: 23.8223, longitude: 90.3654, radiusKm: 25 }],
};

void test("empty filters match everything", () => {
  assert.equal(matchesSavedSearch({}, base), true);
});

void test("q matches title/description case-insensitively", () => {
  assert.equal(matchesSavedSearch({ q: "website" }, base), true);
  assert.equal(matchesSavedSearch({ q: "plumbing" }, base), false);
});

void test("category/type/mode/price filters", () => {
  assert.equal(matchesSavedSearch({ category: "Web-Development" }, base), true);
  assert.equal(matchesSavedSearch({ category: "design" }, base), false);
  assert.equal(matchesSavedSearch({ type: "PHYSICAL" }, base), false);
  assert.equal(matchesSavedSearch({ deliveryMode: "ONSITE" }, base), false);
  assert.equal(matchesSavedSearch({ minPrice: 400000, maxPrice: 600000 }, base), true);
  assert.equal(matchesSavedSearch({ minPrice: 500001 }, base), false);
  assert.equal(matchesSavedSearch({ maxPrice: 499999 }, base), false);
});

void test("city matches legacy text or any area; district equals any area district", () => {
  assert.equal(matchesSavedSearch({ city: "dhaka" }, base), true);
  assert.equal(matchesSavedSearch({ city: "Sylhet" }, base), false);
  assert.equal(matchesSavedSearch({ district: "mirpur" }, base), true);
  assert.equal(matchesSavedSearch({ district: "Uttara" }, base), false);
  const noAreas: AlertableService = { ...base, areas: [], locationCity: "Dhaka Division" };
  assert.equal(matchesSavedSearch({ city: "Dhaka" }, noAreas), true, "legacy city contains-match preserved");
  assert.equal(matchesSavedSearch({ district: "Mirpur" }, noAreas), false);
});

void test("radius matches coordinate areas within saved radius only", () => {
  assert.equal(matchesSavedSearch({ lat: 23.8223, lng: 90.3654, radiusKm: 5 }, base), true);
  assert.equal(matchesSavedSearch({ lat: 24.8949, lng: 91.8687, radiusKm: 5 }, base), false);
});

void test("normalize drops empties, trims, lowercases category, defaults radius", () => {
  const out = normalizeSavedSearchFilters({ q: "  ", category: " Web-Dev ", city: " Dhaka ", lat: 23.8, lng: 90.4 } as never);
  assert.deepEqual(out, { category: "web-dev", city: "Dhaka", lat: 23.8, lng: 90.4, radiusKm: 25 });
});

void test("normalize rejects unpaired lat/lng and inverted price range", () => {
  assert.throws(() => normalizeSavedSearchFilters({ lat: 23.8 } as never), /together/);
  assert.throws(() => normalizeSavedSearchFilters({ minPrice: 10, maxPrice: 5 } as never), /maxPrice/);
});
