export const MAX_CALLBACK_BYTES = 64;

/**
 * Ensures any callback_data string strictly stays within Telegram's 64-byte UTF-8 limit.
 */
export function assertCallbackData(data: string): string {
  const bytes = Buffer.byteLength(data, "utf8");
  if (bytes > MAX_CALLBACK_BYTES) {
    throw new Error(
      `callback_data exceeds ${MAX_CALLBACK_BYTES} bytes (${bytes}): ${data}`
    );
  }
  return data;
}

export function canFitDirectId(prefix: "d:" | "f:", id: string): boolean {
  return Buffer.byteLength(`${prefix}${id}`, "utf8") <= MAX_CALLBACK_BYTES;
}

export function cbMenu(page = 0): string {
  return assertCallbackData(`m:${Math.max(0, page)}`);
}

export function cbCategory(catIdx: number, page = 0): string {
  return assertCallbackData(`c:${catIdx}:${Math.max(0, page)}`);
}

export function cbSpecialty(specIdx: number, page = 0): string {
  return assertCallbackData(`s:${specIdx}:${Math.max(0, page)}`);
}

export function cbSection(secIdx: number, page = 0): string {
  return assertCallbackData(`k:${secIdx}:${Math.max(0, page)}`);
}

export function cbCatalogItem(itemIdx: number): string {
  return assertCallbackData(`o:${itemIdx}`);
}

export function cbDriveFolder(
  folderId: string,
  page: number,
  indexOnPage: number
): string {
  const direct = `d:${folderId}`;
  if (Buffer.byteLength(direct, "utf8") <= MAX_CALLBACK_BYTES) {
    return direct;
  }
  return assertCallbackData(`di:${page}:${indexOnPage}`);
}

export function cbDriveFile(
  fileId: string,
  page: number,
  indexOnPage: number
): string {
  const direct = `f:${fileId}`;
  if (Buffer.byteLength(direct, "utf8") <= MAX_CALLBACK_BYTES) {
    return direct;
  }
  return assertCallbackData(`fi:${page}:${indexOnPage}`);
}

export function cbDrivePage(page: number): string {
  return assertCallbackData(`dp:${Math.max(0, page)}`);
}

export function cbSearchPage(page: number): string {
  return assertCallbackData(`sq:${Math.max(0, page)}`);
}

export const CB_BACK = "bk";
export const CB_HOME = "hm";
export const CB_NOOP = "noop";

export type ParsedCallback =
  | { type: "menu"; page: number }
  | { type: "category"; catIdx: number; page: number }
  | { type: "specialty"; specIdx: number; page: number }
  | { type: "section"; secIdx: number; page: number }
  | { type: "catalogItem"; itemIdx: number }
  | { type: "folderDirect"; folderId: string }
  | { type: "folderIndex"; page: number; indexOnPage: number }
  | { type: "fileDirect"; fileId: string }
  | { type: "fileIndex"; page: number; indexOnPage: number }
  | { type: "drivePage"; page: number }
  | { type: "searchPage"; page: number }
  | { type: "back" }
  | { type: "home" }
  | { type: "noop" }
  | { type: "unknown"; raw: string };

function parseNonNegInt(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

export function parseCallbackData(raw: string): ParsedCallback {
  if (raw === CB_BACK) return { type: "back" };
  if (raw === CB_HOME) return { type: "home" };
  if (raw === CB_NOOP) return { type: "noop" };

  const parts = raw.split(":");
  const tag = parts[0];

  switch (tag) {
    case "m": {
      const page = parseNonNegInt(parts[1]);
      if (page !== null && parts.length === 2) return { type: "menu", page };
      break;
    }
    case "c": {
      const catIdx = parseNonNegInt(parts[1]);
      const page = parseNonNegInt(parts[2]);
      if (catIdx !== null && page !== null && parts.length === 3) {
        return { type: "category", catIdx, page };
      }
      break;
    }
    case "s": {
      const specIdx = parseNonNegInt(parts[1]);
      const page = parseNonNegInt(parts[2]);
      if (specIdx !== null && page !== null && parts.length === 3) {
        return { type: "specialty", specIdx, page };
      }
      break;
    }
    case "k": {
      const secIdx = parseNonNegInt(parts[1]);
      const page = parseNonNegInt(parts[2]);
      if (secIdx !== null && page !== null && parts.length === 3) {
        return { type: "section", secIdx, page };
      }
      break;
    }
    case "o": {
      const itemIdx = parseNonNegInt(parts[1]);
      if (itemIdx !== null && parts.length === 2) {
        return { type: "catalogItem", itemIdx };
      }
      break;
    }
    case "d": {
      const folderId = parts.slice(1).join(":");
      if (folderId && /^[A-Za-z0-9_-]+$/.test(folderId)) {
        return { type: "folderDirect", folderId };
      }
      break;
    }
    case "di": {
      const page = parseNonNegInt(parts[1]);
      const indexOnPage = parseNonNegInt(parts[2]);
      if (page !== null && indexOnPage !== null && parts.length === 3) {
        return { type: "folderIndex", page, indexOnPage };
      }
      break;
    }
    case "f": {
      const fileId = parts.slice(1).join(":");
      if (fileId && /^[A-Za-z0-9_-]+$/.test(fileId)) {
        return { type: "fileDirect", fileId };
      }
      break;
    }
    case "fi": {
      const page = parseNonNegInt(parts[1]);
      const indexOnPage = parseNonNegInt(parts[2]);
      if (page !== null && indexOnPage !== null && parts.length === 3) {
        return { type: "fileIndex", page, indexOnPage };
      }
      break;
    }
    case "dp": {
      const page = parseNonNegInt(parts[1]);
      if (page !== null && parts.length === 2) {
        return { type: "drivePage", page };
      }
      break;
    }
    case "sq": {
      const page = parseNonNegInt(parts[1]);
      if (page !== null && parts.length === 2) {
        return { type: "searchPage", page };
      }
      break;
    }
  }

  return { type: "unknown", raw };
}
