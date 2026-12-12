import assert from "node:assert/strict";
import test from "node:test";
import { getCatalog, searchCatalog } from "../src/catalog.js";

test("catalog.json is complete, structured, and preserves multilingual labels", () => {
  const catalog = getCatalog();
  assert.equal(catalog.categories.length, 15);
  assert.equal(catalog.specialties.length, 72);
  assert.equal(catalog.sections.length, 178);
  assert.ok(catalog.items.length >= 7000);
  assert.equal(catalog.stats.uniqueDriveIds, 5998);

  for (const item of catalog.items) {
    assert.match(item.driveId, /^[A-Za-z0-9_-]+$/);
    assert.ok(item.url.startsWith("https://drive.google.com/"));
    assert.ok(item.label.length > 0);
  }
});

test("searchCatalog finds Arabic, French, English, and accent-insensitive matches", () => {
  const infoHits = searchCatalog("informatique");
  assert.ok(infoHits.length > 0);
  assert.ok(infoHits.some((h) => h.title.includes("Informatique")));

  const aiHits = searchCatalog("IA");
  assert.ok(aiHits.length > 0);
  assert.ok(aiHits.some((h) => h.title.includes("Intelligence Artificielle")));

  const arabicHits = searchCatalog("حقوق");
  assert.ok(arabicHits.length > 0);
  assert.ok(arabicHits.some((h) => h.title.includes("حقوق")));

  // Accent-insensitive French search
  const medHits = searchCatalog("medecine");
  assert.ok(medHits.length > 0);
  assert.ok(medHits.some((h) => h.title.includes("Médecine")));

  // Arabic alef normalization (أ / ا)
  const psyHits = searchCatalog("علم النفس");
  assert.ok(psyHits.length > 0);
});
