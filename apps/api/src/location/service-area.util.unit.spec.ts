import { strict as assert } from "node:assert";
import test from "node:test";
import { evaluateCoverage, hasCustomerLocation, haversineKm, matchesArea, validateAreasInput } from "./service-area.util";

void test("haversineKm: Dhaka-Mirpur is roughly 5 km, identical points 0", () => {
  const d = haversineKm(23.8103, 90.4125, 23.8223, 90.3654);
  assert.ok(d > 3 && d < 8, `got ${d}`);
  assert.equal(haversineKm(23.81, 90.41, 23.81, 90.41), 0);
});

void test("matchesArea: city/district case-insensitive equals", () => {
  assert.equal(matchesArea({ city: "Dhaka" }, { city: "dhaka" }), true);
  assert.equal(matchesArea({ district: "Mirpur" }, { district: "MIRPUR" }), true);
  assert.equal(matchesArea({ city: "Dhaka" }, { city: "Chattogram" }), false);
  assert.equal(matchesArea({ city: "Dhaka" }, {}), false);
});

void test("matchesArea: geo radius with default 25km and explicit radius", () => {
  const dhaka = { latitude: 23.8103, longitude: 90.4125 };
  assert.equal(matchesArea(dhaka, { latitude: 23.8223, longitude: 90.3654 }), true, "within default 25km");
  assert.equal(matchesArea({ ...dhaka, radiusKm: 2 }, { latitude: 23.8223, longitude: 90.3654 }), false, "outside explicit 2km");
  assert.equal(matchesArea(dhaka, { city: "Dhaka" }), false, "coords-only area does not text-match");
});

void test("evaluateCoverage: structured areas require location and a match", () => {
  const areas = [{ city: "Dhaka", district: "Mirpur" }];
  assert.equal(evaluateCoverage({ areas, customer: {} }), "needs-location");
  assert.equal(evaluateCoverage({ areas, customer: { city: "dhaka" } }), "allow");
  assert.equal(evaluateCoverage({ areas, customer: { district: "mirpur" } }), "allow");
  assert.equal(evaluateCoverage({ areas, customer: { city: "Sylhet" } }), "outside");
});

void test("evaluateCoverage: legacy city fallback contains-match; coords-only passes", () => {
  assert.equal(evaluateCoverage({ areas: [], legacyCity: "Dhaka", customer: { city: "dhaka" } }), "allow");
  assert.equal(evaluateCoverage({ areas: [], legacyCity: "Dhaka Division", customer: { city: "Dhaka" } }), "allow");
  assert.equal(evaluateCoverage({ areas: [], legacyCity: "Dhaka", customer: { city: "Khulna" } }), "outside");
  assert.equal(evaluateCoverage({ areas: [], legacyCity: "Dhaka", customer: {} }), "needs-location");
  assert.equal(evaluateCoverage({ areas: [], legacyCity: "Dhaka", customer: { latitude: 23.8, longitude: 90.4 } }), "allow");
});

void test("evaluateCoverage: notes-only legacy (no city/label) fails open", () => {
  assert.equal(evaluateCoverage({ areas: [], customer: {} }), "allow");
});

void test("hasCustomerLocation: text or coord pair required", () => {
  assert.equal(hasCustomerLocation({ city: "Dhaka" }), true);
  assert.equal(hasCustomerLocation({ latitude: 23.8, longitude: 90.4 }), true);
  assert.equal(hasCustomerLocation({ latitude: 23.8 }), false);
  assert.equal(hasCustomerLocation({}), false);
});

void test("validateAreasInput: pair/radius/empty rules", () => {
  assert.equal(validateAreasInput(undefined), null);
  assert.equal(validateAreasInput([{ city: "Dhaka" }]), null);
  assert.equal(validateAreasInput([{ latitude: 23.8, longitude: 90.4, radiusKm: 10 }]), null);
  assert.match(validateAreasInput([{ latitude: 23.8 }]) ?? "", /together/);
  assert.match(validateAreasInput([{ radiusKm: 10 }]) ?? "", /requires latitude/);
  assert.match(validateAreasInput([{ latitude: 23.8, longitude: 90.4, radiusKm: 0 }]) ?? "", /radiusKm/);
  assert.match(validateAreasInput([{}]) ?? "", /needs a city/);
  assert.match(validateAreasInput([{ city: "Dhaka", latitude: 999, longitude: 0 }]) ?? "", /latitude/);
});
