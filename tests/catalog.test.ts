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

test("specialties order sections following LMD academic progression (L1 -> L2 -> L3 -> M1 -> M2 -> Doctorat)", () => {
  const catalog = getCatalog();

  const getSectionTitles = (titleFragment: string): string[] => {
    const sp = catalog.specialties.find((s) => s.title.includes(titleFragment));
    assert.ok(sp, `Missing specialty matching ${titleFragment}`);
    return sp.sectionIndices.map((idx) => catalog.sections[idx]!.title);
  };

  const infoTitles = getSectionTitles("Informatique (INFO)");
  assert.ok(infoTitles.indexOf("Licence01") < infoTitles.indexOf("Licence02"));
  assert.ok(infoTitles.indexOf("Licence02") < infoTitles.indexOf("Licence03"));
  assert.ok(
    infoTitles.findIndex((t) => t.includes("GL")) <
      infoTitles.findIndex((t) => t.includes("IA"))
  );
  assert.ok(
    infoTitles.findIndex((t) => t.includes("IA")) <
      infoTitles.indexOf("Doctorat")
  );
  assert.ok(infoTitles.indexOf("Doctorat") < infoTitles.indexOf("Mémoires"));

  const bioTitles = getSectionTitles("Sciences Biologiques (SB)");
  assert.ok(
    bioTitles.findIndex((t) => t.includes("Licence02")) <
      bioTitles.findIndex((t) => t.includes("Licence03"))
  );
  assert.ok(
    bioTitles.findIndex((t) => t.includes("Licence03")) <
      bioTitles.findIndex((t) => t.includes("Master01"))
  );
  assert.ok(
    bioTitles.findIndex((t) => t.includes("Master01")) <
      bioTitles.indexOf("Master02")
  );
  assert.ok(bioTitles.indexOf("Master02") < bioTitles.indexOf("Doctorat"));

  const mathTitles = getSectionTitles("Mathématiques (MATH)");
  assert.ok(
    mathTitles.findIndex((t) => t.includes("Licence01")) <
      mathTitles.findIndex((t) => t.includes("Licence02"))
  );
  assert.ok(
    mathTitles.findIndex((t) => t.includes("Licence02")) <
      mathTitles.findIndex((t) => t.includes("Master01"))
  );
  assert.ok(
    mathTitles.findIndex((t) => t.includes("Master01")) <
      mathTitles.indexOf("Doctorat")
  );

  const gmTitles = getSectionTitles("Génie Mécanique (GM)");
  assert.ok(
    gmTitles.findIndex((t) => t.includes("Licence03")) <
      gmTitles.findIndex((t) => t.includes("Master01"))
  );
  assert.ok(
    gmTitles.findIndex((t) => t.includes("Master01")) <
      gmTitles.indexOf("Doctorat")
  );
});
