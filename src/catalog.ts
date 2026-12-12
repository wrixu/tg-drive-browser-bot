import fs from "node:fs";
import path from "node:path";
import type {
  Catalog,
  CatalogCategory,
  CatalogItem,
  CatalogSection,
  CatalogSpecialty,
} from "./types.js";

let cachedCatalog: Catalog | null = null;

function resolveCatalogPath(): string {
  const candidates = [
    path.resolve(process.cwd(), "data", "catalog.json"),
    path.resolve(new URL("../data/catalog.json", import.meta.url).pathname),
    path.resolve(new URL("../../data/catalog.json", import.meta.url).pathname),
  ];
  for (const p of candidates) {
    // Handle Windows file URL leading slash if pathname was used
    const clean =
      process.platform === "win32" && /^\/[A-Za-z]:/.test(p) ? p.slice(1) : p;
    if (fs.existsSync(clean)) return clean;
  }
  return candidates[0]!;
}

export function getCatalog(): Catalog {
  if (cachedCatalog) return cachedCatalog;
  const catalogPath = resolveCatalogPath();
  const raw = fs.readFileSync(catalogPath, "utf8");
  cachedCatalog = JSON.parse(raw) as Catalog;
  return cachedCatalog;
}

export function getCategory(catIdx: number): CatalogCategory | null {
  const catalog = getCatalog();
  return catalog.categories[catIdx] ?? null;
}

export function getSpecialty(specIdx: number): CatalogSpecialty | null {
  const catalog = getCatalog();
  return catalog.specialties[specIdx] ?? null;
}

export function getSection(secIdx: number): CatalogSection | null {
  const catalog = getCatalog();
  return catalog.sections[secIdx] ?? null;
}

export function getCatalogItem(itemIdx: number): CatalogItem | null {
  const catalog = getCatalog();
  return catalog.items[itemIdx] ?? null;
}

/**
 * Normalizes Arabic, French, and English text for tolerant multilingual search.
 */
export function normalizeForSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Latin accents
    .replace(/[\u064B-\u065F\u0670]/g, "") // Arabic diacritics
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export interface SearchHit {
  kind: "specialty" | "section";
  idx: number;
  title: string;
  subtitle: string;
  itemCount: number;
  score: number;
}

interface SearchIndexEntry {
  kind: "specialty" | "section";
  idx: number;
  title: string;
  subtitle: string;
  itemCount: number;
  normTitle: string;
  normFull: string;
  tokens: string[];
}

let cachedSearchIndex: SearchIndexEntry[] | null = null;

function getSearchIndex(): SearchIndexEntry[] {
  if (cachedSearchIndex) return cachedSearchIndex;
  const catalog = getCatalog();
  const entries: SearchIndexEntry[] = [];

  for (const sp of catalog.specialties) {
    const cat = catalog.categories[sp.catIdx];
    const itemCount = sp.sectionIndices.reduce(
      (sum, sidx) => sum + (catalog.sections[sidx]?.itemIndices.length ?? 0),
      0
    );
    const normTitle = normalizeForSearch(sp.title);
    const normFull = normalizeForSearch(
      `${sp.title} ${sp.indexLabel} ${cat?.title ?? ""} ${cat?.subtitle ?? ""}`
    );
    entries.push({
      kind: "specialty",
      idx: sp.idx,
      title: sp.title,
      subtitle: cat?.title ?? "",
      itemCount,
      normTitle,
      normFull,
      tokens: normFull.split(/[^a-z0-9\u0600-\u06ff]+/).filter(Boolean),
    });
  }

  for (const sec of catalog.sections) {
    const sp = catalog.specialties[sec.specIdx];
    const normTitle = normalizeForSearch(sec.title);
    // Avoid cluttering search with generic section titles unless combined with specialty
    const normFull = normalizeForSearch(
      `${sec.title} ${sp?.title ?? ""} ${sp?.indexLabel ?? ""}`
    );
    entries.push({
      kind: "section",
      idx: sec.idx,
      title: `${sp?.indexLabel ?? sp?.title ?? ""} › ${sec.title}`.trim(),
      subtitle: `${sec.itemIndices.length} Drive folders`,
      itemCount: sec.itemIndices.length,
      normTitle,
      normFull,
      tokens: normFull.split(/[^a-z0-9\u0600-\u06ff]+/).filter(Boolean),
    });
  }

  cachedSearchIndex = entries;
  return entries;
}

export function searchCatalog(query: string, limit = 40): SearchHit[] {
  const normQuery = normalizeForSearch(query);
  if (!normQuery) return [];

  const queryTerms = normQuery.split(/\s+/).filter(Boolean);
  const index = getSearchIndex();
  const results: SearchHit[] = [];

  for (const entry of index) {
    const allTermsMatch = queryTerms.every((t) => entry.normFull.includes(t));
    if (!allTermsMatch) continue;

    let score = 0;
    if (entry.normTitle === normQuery) score += 120;
    else if (entry.normTitle.startsWith(normQuery)) score += 80;
    else if (entry.normTitle.includes(normQuery)) score += 55;

    // Exact token match (great for acronyms like IA, GL, SM, ST, ENS, ASR)
    for (const term of queryTerms) {
      if (entry.tokens.includes(term)) score += 35;
    }

    // Prefer specialties slightly over generic sections when score ties
    if (entry.kind === "specialty") score += 20;

    // Skip generic section hits if query only matched the parent specialty name
    if (
      entry.kind === "section" &&
      !queryTerms.some((t) => entry.normTitle.includes(t))
    ) {
      continue;
    }

    results.push({
      kind: entry.kind,
      idx: entry.idx,
      title: entry.title,
      subtitle: entry.subtitle,
      itemCount: entry.itemCount,
      score,
    });
  }

  results.sort((a, b) => b.score - a.score || b.itemCount - a.itemCount);
  return results.slice(0, limit);
}
