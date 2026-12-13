import { InlineKeyboard } from "grammy";
import type { Message } from "grammy/types";
import {
  CB_BACK,
  CB_HOME,
  CB_NOOP,
  cbCatalogItem,
  cbCategory,
  cbDriveFile,
  cbDriveFolder,
  cbDrivePage,
  cbMenu,
  cbSearchPage,
  cbSection,
  cbSpecialty,
} from "./callbacks.js";
import {
  getCatalog,
  getCategory,
  getSection,
  getSpecialty,
  type SearchHit,
} from "./catalog.js";
import {
  getDriveDirectDownloadUrl,
  getDriveWebViewUrl,
  getWorkspaceExportPdfUrl,
} from "./drive.js";
import type { BreadcrumbNode, ResolvedDriveEntry } from "./types.js";

export const MENU_PAGE_SIZE = 8;
export const SECTION_PAGE_SIZE = 10;
export const DRIVE_PAGE_SIZE = 8;
export const SEARCH_PAGE_SIZE = 8;

export interface RenderedView {
  text: string;
  keyboard: InlineKeyboard;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function truncateLabel(input: string, maxLen = 42): string {
  const clean = input.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function getEntryIcon(entry: ResolvedDriveEntry): string {
  if (entry.isFolder) return "📁";
  const mime = entry.effectiveMimeType.toLowerCase();
  if (mime.startsWith("image/")) return "🖼️";
  if (mime === "application/pdf") return "📕";
  if (mime.startsWith("video/")) return "🎬";
  if (mime.startsWith("audio/")) return "🎵";
  if (
    mime === "application/vnd.google-apps.document" ||
    mime.includes("wordprocessing") ||
    mime.includes("msword")
  ) {
    return "📝";
  }
  if (
    mime === "application/vnd.google-apps.spreadsheet" ||
    mime.includes("spreadsheet") ||
    mime.includes("excel") ||
    mime === "text/csv"
  ) {
    return "📊";
  }
  if (
    mime === "application/vnd.google-apps.presentation" ||
    mime.includes("presentation") ||
    mime.includes("powerpoint")
  ) {
    return "📽️";
  }
  if (
    mime.includes("zip") ||
    mime.includes("rar") ||
    mime.includes("7z") ||
    mime.includes("tar") ||
    mime.includes("gzip") ||
    mime.includes("compressed")
  ) {
    return "🗜️";
  }
  return "📄";
}

export function paginate<T>(
  list: readonly T[],
  requestedPage: number,
  pageSize: number
): { items: T[]; page: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const page = Math.min(Math.max(0, requestedPage), totalPages - 1);
  const start = page * pageSize;
  return {
    items: list.slice(start, start + pageSize),
    page,
    totalPages,
  };
}

function addPaginationRow(
  kb: InlineKeyboard,
  page: number,
  totalPages: number,
  makeCb: (p: number) => string
): void {
  if (totalPages <= 1) return;
  if (page > 0) {
    kb.text("⬅️ السابق · Prev", makeCb(page - 1));
  }
  kb.text(`📄 ${page + 1}/${totalPages}`, CB_NOOP);
  if (page < totalPages - 1) {
    kb.text("Next · التالي ➡️", makeCb(page + 1));
  }
  kb.row();
}

export function renderMainMenu(requestedPage = 0): RenderedView {
  const catalog = getCatalog();
  const { items, page, totalPages } = paginate(
    catalog.categories,
    requestedPage,
    MENU_PAGE_SIZE
  );

  const kb = new InlineKeyboard();
  for (const cat of items) {
    const label = `${cat.title} (${cat.specialtyIndices.length})`;
    kb.text(truncateLabel(label, 48), cbCategory(cat.idx, 0)).row();
  }

  addPaginationRow(kb, page, totalPages, cbMenu);

  const text = [
    "🎓 <b>مكتبة Google Drive الجامعية | University Drive Browser</b>",
    "",
    `📚 <b>${catalog.stats.categories}</b> ميدان/كلية · <b>${catalog.stats.specialties}</b> تخصص · <b>${catalog.stats.uniqueDriveIds.toLocaleString("en-US")}</b> مجلد Drive`,
    "",
    "اختر الميدان لتصفح المجلدات وتحميل الملفات مباشرة داخل تيليغرام، أو ابحث عبر <code>/search &lt;كلمة البحث&gt;</code> (أو أرسل اسم التخصص مباشرة بالعربية، الفرنسية أو الإنجليزية).",
  ].join("\n");

  return { text, keyboard: kb };
}

export function renderCategoryView(
  catIdx: number,
  requestedPage = 0
): RenderedView | null {
  const cat = getCategory(catIdx);
  if (!cat) return null;

  // Smart skip: if category has only 1 specialty, jump straight to its specialty view
  if (cat.specialtyIndices.length === 1) {
    const onlySpecIdx = cat.specialtyIndices[0]!;
    return renderSpecialtyView(onlySpecIdx, requestedPage);
  }

  const catalog = getCatalog();
  const specs = cat.specialtyIndices
    .map((idx) => catalog.specialties[idx])
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  const { items, page, totalPages } = paginate(
    specs,
    requestedPage,
    MENU_PAGE_SIZE
  );

  const kb = new InlineKeyboard();
  for (const sp of items) {
    const folderCount = sp.sectionIndices.reduce(
      (sum, sidx) => sum + (catalog.sections[sidx]?.itemIndices.length ?? 0),
      0
    );
    kb.text(
      truncateLabel(`${sp.title} (${folderCount})`, 48),
      cbSpecialty(sp.idx, 0)
    ).row();
  }

  addPaginationRow(kb, page, totalPages, (p) => cbCategory(catIdx, p));
  kb.text("🔙 رجوع · Back", cbMenu(Math.floor(catIdx / MENU_PAGE_SIZE))).text(
    "🏠 الرئيسية · Home",
    CB_HOME
  );

  const text = [
    `<b>${escapeHtml(cat.title)}</b>`,
    `<i>${escapeHtml(cat.subtitle)}</i>`,
    "",
    `اختر التخصص | Select specialty (${specs.length}):`,
  ].join("\n");

  return { text, keyboard: kb };
}

export function renderSpecialtyView(
  specIdx: number,
  requestedPage = 0
): RenderedView | null {
  const sp = getSpecialty(specIdx);
  if (!sp) return null;
  const cat = getCategory(sp.catIdx);
  if (!cat) return null;

  // Smart skip: if specialty has only 1 section, jump straight to its Drive folders
  if (sp.sectionIndices.length === 1) {
    const onlySecIdx = sp.sectionIndices[0]!;
    return renderSectionView(onlySecIdx, requestedPage);
  }

  const catalog = getCatalog();
  const secs = sp.sectionIndices
    .map((idx) => catalog.sections[idx])
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  const { items, page, totalPages } = paginate(
    secs,
    requestedPage,
    MENU_PAGE_SIZE
  );

  const kb = new InlineKeyboard();
  for (const sec of items) {
    kb.text(
      truncateLabel(`📂 ${sec.title} (${sec.itemIndices.length})`, 48),
      cbSection(sec.idx, 0)
    ).row();
  }

  addPaginationRow(kb, page, totalPages, (p) => cbSpecialty(specIdx, p));

  const backCb =
    cat.specialtyIndices.length === 1
      ? cbMenu(Math.floor(cat.idx / MENU_PAGE_SIZE))
      : cbCategory(cat.idx, 0);
  kb.text("🔙 رجوع · Back", backCb).text("🏠 الرئيسية · Home", CB_HOME);

  const text = [
    `<b>${escapeHtml(cat.title)}</b> › <b>${escapeHtml(sp.title)}</b>`,
    "",
    `اختر المستوى أو الفرع | Select section (${secs.length}):`,
  ].join("\n");

  return { text, keyboard: kb };
}

export function renderSectionView(
  secIdx: number,
  requestedPage = 0
): RenderedView | null {
  const sec = getSection(secIdx);
  if (!sec) return null;
  const sp = getSpecialty(sec.specIdx);
  const cat = getCategory(sec.catIdx);
  if (!sp || !cat) return null;

  const catalog = getCatalog();
  const entries = sec.itemIndices
    .map((idx) => catalog.items[idx])
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const { items, page, totalPages } = paginate(
    entries,
    requestedPage,
    SECTION_PAGE_SIZE
  );

  const kb = new InlineKeyboard();
  for (let i = 0; i < items.length; i += 2) {
    const left = items[i]!;
    const right = items[i + 1];
    kb.text(`📁 ${truncateLabel(left.label, 24)}`, cbCatalogItem(left.idx));
    if (right) {
      kb.text(`📁 ${truncateLabel(right.label, 24)}`, cbCatalogItem(right.idx));
    }
    kb.row();
  }

  addPaginationRow(kb, page, totalPages, (p) => cbSection(secIdx, p));

  let backCb: string;
  if (sp.sectionIndices.length > 1) {
    const posInSpec = sp.sectionIndices.indexOf(secIdx);
    const specPage = posInSpec >= 0 ? Math.floor(posInSpec / MENU_PAGE_SIZE) : 0;
    backCb = cbSpecialty(sp.idx, specPage);
  } else if (cat.specialtyIndices.length > 1) {
    const posInCat = cat.specialtyIndices.indexOf(sp.idx);
    const catPage = posInCat >= 0 ? Math.floor(posInCat / MENU_PAGE_SIZE) : 0;
    backCb = cbCategory(cat.idx, catPage);
  } else {
    backCb = cbMenu(Math.floor(cat.idx / MENU_PAGE_SIZE));
  }

  kb.text("🔙 رجوع · Back", backCb).text("🏠 الرئيسية · Home", CB_HOME);

  const text = [
    `<b>${escapeHtml(sp.title)}</b>`,
    `📂 <b>${escapeHtml(sec.title)}</b>`,
    "",
    `اختر مجلد Drive للتصفح | Select a Drive folder (${entries.length}):`,
  ].join("\n");

  return { text, keyboard: kb };
}

export function formatBreadcrumbHtml(trail: BreadcrumbNode[]): string {
  // Keep root anchor (carries backRef) + latest nodes to fit comfortably within 4096 chars
  const trimmed =
    trail.length > 6
      ? [trail[0]!, ...trail.slice(trail.length - 5)]
      : trail;

  const parts = trimmed.map((node, i) => {
    const hash = i === 0 && node.backRef ? `#c=${node.backRef}` : "";
    const url = `https://drive.google.com/drive/folders/${node.folderId}${hash}`;
    const label = escapeHtml(truncateLabel(node.name, 26));
    return `<a href="${url}">${label}</a>`;
  });

  if (trail.length > 6) {
    return `${parts[0]} › … › ${parts.slice(1).join(" › ")}`;
  }
  return parts.join(" › ");
}

export function parseBreadcrumbsFromMessage(
  message: Message | undefined
): BreadcrumbNode[] {
  if (!message || !message.text || !message.entities) return [];
  const trail: BreadcrumbNode[] = [];

  for (const entity of message.entities) {
    if (entity.type !== "text_link" || !entity.url) continue;
    let parsed: URL;
    try {
      parsed = new URL(entity.url);
    } catch {
      continue;
    }
    if (parsed.hostname !== "drive.google.com") continue;
    const match = parsed.pathname.match(/\/folders\/([A-Za-z0-9_-]+)/);
    if (!match) continue;

    const folderId = match[1]!;
    const name = message.text.slice(
      entity.offset,
      entity.offset + entity.length
    );
    let backRef: string | undefined;
    if (parsed.hash.startsWith("#c=")) {
      backRef = parsed.hash.slice(3);
    }
    trail.push({ folderId, name: name || "Folder", backRef });
  }

  return trail;
}

export function renderDriveFolderView(params: {
  breadcrumbs: BreadcrumbNode[];
  entries: ResolvedDriveEntry[];
  requestedPage: number;
  contextSubtitle?: string;
}): RenderedView {
  const { breadcrumbs, entries, requestedPage, contextSubtitle } = params;
  const current = breadcrumbs[breadcrumbs.length - 1]!;
  const { items, page, totalPages } = paginate(
    entries,
    requestedPage,
    DRIVE_PAGE_SIZE
  );

  const folderCount = entries.filter((e) => e.isFolder).length;
  const fileCount = entries.length - folderCount;

  const kb = new InlineKeyboard();
  for (let i = 0; i < items.length; i += 1) {
    const entry = items[i]!;
    const icon = getEntryIcon(entry);
    const sizeSuffix =
      !entry.isFolder && entry.sizeBytes !== null
        ? ` · ${formatBytes(entry.sizeBytes)}`
        : "";
    const maxNameLen = sizeSuffix ? Math.max(18, 42 - sizeSuffix.length) : 42;
    const label = `${icon} ${truncateLabel(entry.name, maxNameLen)}${sizeSuffix}`;

    const cb = entry.isFolder
      ? cbDriveFolder(entry.effectiveId, page, i)
      : cbDriveFile(entry.effectiveId, page, i);
    kb.text(label, cb).row();
  }

  addPaginationRow(kb, page, totalPages, cbDrivePage);

  kb.url("🔗 فتح في Drive · Open", getDriveWebViewUrl(current.folderId, true)).row();
  kb.text("🔙 رجوع · Back", CB_BACK).text("🏠 الرئيسية · Home", CB_HOME);

  const lines = [
    `📁 <b>${escapeHtml(truncateLabel(current.name, 60))}</b>`,
    `📍 ${formatBreadcrumbHtml(breadcrumbs)}`,
  ];
  if (contextSubtitle) {
    lines.push(`<i>${escapeHtml(contextSubtitle)}</i>`);
  }
  lines.push("");
  if (entries.length === 0) {
    lines.push("<i>هذا المجلد فارغ · This folder is empty.</i>");
  } else {
    lines.push(
      `📊 <b>${folderCount}</b> مجلد (folders) · <b>${fileCount}</b> ملف (files)`
    );
  }

  return {
    text: lines.join("\n"),
    keyboard: kb,
  };
}

export function renderSearchResults(
  query: string,
  hits: SearchHit[],
  requestedPage = 0
): RenderedView {
  const { items, page, totalPages } = paginate(
    hits,
    requestedPage,
    SEARCH_PAGE_SIZE
  );

  const kb = new InlineKeyboard();
  for (const hit of items) {
    const prefix = hit.kind === "specialty" ? "🎓" : "📂";
    const cb =
      hit.kind === "specialty"
        ? cbSpecialty(hit.idx, 0)
        : cbSection(hit.idx, 0);
    kb.text(
      truncateLabel(`${prefix} ${hit.title} (${hit.itemCount})`, 48),
      cb
    ).row();
  }

  addPaginationRow(kb, page, totalPages, cbSearchPage);
  kb.text("🏠 الرئيسية · Home", CB_HOME);

  const lines = [`🔍 بحث | Search: <code>${escapeHtml(query)}</code>`];
  if (hits.length === 0) {
    lines.push(
      "",
      "لم يتم العثور على نتائج مطابقة · No matching folders found.",
      "جرب كلمة أقصر بالعربية، الفرنسية أو الإنجليزية (مثال: <code>info</code>، <code>médecine</code>، <code>حقوق</code>، <code>IA</code>، <code>chimie</code>)."
    );
  } else {
    lines.push(
      `تم العثور على <b>${hits.length}</b> نتيجة مطابقة (${hits.length} matches):`
    );
  }

  return {
    text: lines.join("\n"),
    keyboard: kb,
  };
}

export function extractSearchQueryFromMessage(
  message: Message | undefined
): string | null {
  if (!message || !message.text || !message.entities) return null;
  for (const entity of message.entities) {
    if (entity.type === "code") {
      return message.text.slice(entity.offset, entity.offset + entity.length);
    }
  }
  return null;
}

export function buildExternalFileKeyboard(entry: ResolvedDriveEntry): InlineKeyboard {
  const kb = new InlineKeyboard();
  const exportPdfUrl = getWorkspaceExportPdfUrl(
    entry.effectiveId,
    entry.effectiveMimeType
  );

  if (exportPdfUrl) {
    kb.url("📄 فتح في Drive · Open", entry.webViewLink)
      .url("⬇️ تصدير PDF · Export", exportPdfUrl)
      .row();
  } else {
    kb.url(
      "⬇️ تحميل مباشر · Download",
      getDriveDirectDownloadUrl(entry.effectiveId)
    )
      .url("🔗 عرض في Drive · View", entry.webViewLink)
      .row();
  }

  return kb;
}
