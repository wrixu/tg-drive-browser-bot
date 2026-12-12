import type { DriveFile, ResolvedDriveEntry } from "./types.js";

export const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
export const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
export const DRIVE_SHORTCUT_MIME = "application/vnd.google-apps.shortcut";
export const GOOGLE_APPS_MIME_PREFIX = "application/vnd.google-apps.";
export const MAX_TELEGRAM_BYTES = 45 * 1024 * 1024; // 45 MB threshold (< 50 MB Bot API limit)
export const MAX_TELEGRAM_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB Telegram sendPhoto limit

export type DriveErrorKind =
  | "MISSING_API_KEY"
  | "INVALID_ID"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "BAD_API_KEY"
  | "RATE_LIMIT"
  | "TOO_LARGE"
  | "TIMEOUT"
  | "NETWORK"
  | "API_ERROR";

export class DriveApiError extends Error {
  readonly kind: DriveErrorKind;
  readonly status?: number;

  constructor(kind: DriveErrorKind, message: string, status?: number) {
    super(message);
    this.name = "DriveApiError";
    this.kind = kind;
    this.status = status;
  }
}

export function assertValidDriveId(id: string): string {
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) {
    throw new DriveApiError("INVALID_ID", `Invalid Google Drive ID: ${id}`);
  }
  return id;
}

export function requireDriveApiKey(explicitKey?: string): string {
  const key = (explicitKey ?? process.env.GOOGLE_DRIVE_API_KEY ?? "").trim();
  if (!key) {
    throw new DriveApiError(
      "MISSING_API_KEY",
      "GOOGLE_DRIVE_API_KEY is not configured."
    );
  }
  return key;
}

export function isGoogleWorkspaceFile(mimeType: string): boolean {
  return (
    mimeType.startsWith(GOOGLE_APPS_MIME_PREFIX) &&
    mimeType !== DRIVE_FOLDER_MIME &&
    mimeType !== DRIVE_SHORTCUT_MIME
  );
}

export function isTelegramPhotoMime(mimeType: string): boolean {
  return (
    mimeType === "image/jpeg" ||
    mimeType === "image/png" ||
    mimeType === "image/webp"
  );
}

export function getDriveWebViewUrl(id: string, isFolder: boolean): string {
  return isFolder
    ? `https://drive.google.com/drive/folders/${id}`
    : `https://drive.google.com/file/d/${id}/view`;
}

export function getDriveDirectDownloadUrl(id: string): string {
  return `https://drive.google.com/uc?export=download&id=${id}`;
}

export function getWorkspaceExportPdfUrl(
  id: string,
  mimeType: string
): string | null {
  switch (mimeType) {
    case "application/vnd.google-apps.document":
      return `https://docs.google.com/document/d/${id}/export?format=pdf`;
    case "application/vnd.google-apps.spreadsheet":
      return `https://docs.google.com/spreadsheets/d/${id}/export?format=pdf`;
    case "application/vnd.google-apps.presentation":
      return `https://docs.google.com/presentation/d/${id}/export?format=pdf`;
    default:
      return null;
  }
}

export function resolveDriveEntry(file: DriveFile): ResolvedDriveEntry {
  const isShortcut = file.mimeType === DRIVE_SHORTCUT_MIME;
  const effectiveId =
    isShortcut && file.shortcutDetails?.targetId
      ? file.shortcutDetails.targetId
      : file.id;
  const effectiveMimeType =
    isShortcut && file.shortcutDetails?.targetMimeType
      ? file.shortcutDetails.targetMimeType
      : file.mimeType;
  const isFolder = effectiveMimeType === DRIVE_FOLDER_MIME;
  const parsedSize =
    file.size !== undefined && /^\d+$/.test(file.size)
      ? Number.parseInt(file.size, 10)
      : null;

  return {
    id: file.id,
    effectiveId,
    name: file.name || "Untitled",
    mimeType: file.mimeType,
    effectiveMimeType,
    isFolder,
    isShortcut,
    sizeBytes: parsedSize,
    webViewLink:
      file.webViewLink || getDriveWebViewUrl(effectiveId, isFolder),
  };
}

async function classifyDriveHttpError(res: Response): Promise<DriveApiError> {
  let detail = `Google Drive API returned HTTP ${res.status}`;
  let reason = "";
  try {
    const body = (await res.json()) as {
      error?: { message?: string; errors?: Array<{ reason?: string }> };
    };
    if (body?.error?.message) detail = body.error.message;
    reason = body?.error?.errors?.[0]?.reason ?? "";
  } catch {
    // ignore non-JSON body
  }

  if (res.status === 404 || reason === "notFound") {
    return new DriveApiError("NOT_FOUND", detail, res.status);
  }
  if (
    res.status === 400 &&
    (reason === "keyInvalid" || /API key not valid/i.test(detail))
  ) {
    return new DriveApiError("BAD_API_KEY", detail, res.status);
  }
  if (res.status === 403) {
    if (
      reason === "rateLimitExceeded" ||
      reason === "userRateLimitExceeded" ||
      reason === "quotaExceeded"
    ) {
      return new DriveApiError("RATE_LIMIT", detail, res.status);
    }
    return new DriveApiError("FORBIDDEN", detail, res.status);
  }
  if (res.status === 429) {
    return new DriveApiError("RATE_LIMIT", detail, res.status);
  }
  return new DriveApiError("API_ERROR", detail, res.status);
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new DriveApiError(
        "TIMEOUT",
        `Request timed out after ${timeoutMs}ms`
      );
    }
    throw new DriveApiError(
      "NETWORK",
      err instanceof Error ? err.message : "Network error contacting Drive API"
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function getFileMetadata(
  fileId: string,
  options?: { apiKey?: string; timeoutMs?: number; fetchImpl?: typeof fetch }
): Promise<ResolvedDriveEntry> {
  const id = assertValidDriveId(fileId);
  const apiKey = requireDriveApiKey(options?.apiKey);
  const timeoutMs = options?.timeoutMs ?? 10_000;
  const fetchImpl = options?.fetchImpl ?? fetch;

  const params = new URLSearchParams({
    fields:
      "id,name,mimeType,size,webViewLink,webContentLink,shortcutDetails(targetId,targetMimeType)",
    supportsAllDrives: "true",
    key: apiKey,
  });

  const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(id)}?${params.toString()}`;
  const res = await fetchWithTimeout(url, timeoutMs, fetchImpl);
  if (!res.ok) {
    throw await classifyDriveHttpError(res);
  }

  const file = (await res.json()) as DriveFile;
  const resolved = resolveDriveEntry(file);

  // If this was a shortcut to a file, follow one hop to get target size and metadata
  if (
    resolved.isShortcut &&
    resolved.effectiveId !== id &&
    !resolved.isFolder &&
    resolved.sizeBytes === null
  ) {
    try {
      const target = await getFileMetadata(resolved.effectiveId, {
        apiKey,
        timeoutMs,
        fetchImpl,
      });
      return {
        ...target,
        name: resolved.name || target.name,
        isShortcut: true,
      };
    } catch {
      return resolved;
    }
  }

  return resolved;
}

export async function listFolderContents(
  folderId: string,
  options?: {
    apiKey?: string;
    timeoutMs?: number;
    maxPages?: number;
    fetchImpl?: typeof fetch;
  }
): Promise<ResolvedDriveEntry[]> {
  const id = assertValidDriveId(folderId);
  const apiKey = requireDriveApiKey(options?.apiKey);
  const timeoutMs = options?.timeoutMs ?? 12_000;
  const maxPages = options?.maxPages ?? 2;
  const fetchImpl = options?.fetchImpl ?? fetch;

  const allEntries: ResolvedDriveEntry[] = [];
  let pageToken: string | undefined;
  let pagesFetched = 0;

  do {
    const params = new URLSearchParams({
      q: `'${id}' in parents and trashed = false`,
      fields:
        "nextPageToken,files(id,name,mimeType,size,webViewLink,shortcutDetails(targetId,targetMimeType))",
      orderBy: "folder,name_natural",
      pageSize: "1000",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
      key: apiKey,
    });
    if (pageToken) params.set("pageToken", pageToken);

    const url = `${DRIVE_API_BASE}/files?${params.toString()}`;
    const res = await fetchWithTimeout(url, timeoutMs, fetchImpl);
    if (!res.ok) {
      throw await classifyDriveHttpError(res);
    }

    const data = (await res.json()) as {
      nextPageToken?: string;
      files?: DriveFile[];
    };

    for (const f of data.files ?? []) {
      allEntries.push(resolveDriveEntry(f));
    }

    pageToken = data.nextPageToken;
    pagesFetched += 1;
  } while (pageToken && pagesFetched < maxPages);

  // Guarantee folders always appear before files while preserving natural name order
  allEntries.sort((a, b) => {
    if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, {
      numeric: true,
      sensitivity: "base",
    });
  });

  return allEntries;
}

export async function openFolderWithMetadata(
  folderId: string,
  options?: { apiKey?: string; fetchImpl?: typeof fetch }
): Promise<{ folderName: string | null; entries: ResolvedDriveEntry[] }> {
  const [metaResult, entries] = await Promise.all([
    getFileMetadata(folderId, options).catch(() => null),
    listFolderContents(folderId, options),
  ]);

  return {
    folderName: metaResult?.name ?? null,
    entries,
  };
}

export async function downloadFileBytes(
  fileId: string,
  options?: {
    apiKey?: string;
    timeoutMs?: number;
    maxBytes?: number;
    fetchImpl?: typeof fetch;
  }
): Promise<{ data: Uint8Array; contentType: string }> {
  const id = assertValidDriveId(fileId);
  const apiKey = requireDriveApiKey(options?.apiKey);
  const timeoutMs = options?.timeoutMs ?? 35_000;
  const maxBytes = options?.maxBytes ?? MAX_TELEGRAM_BYTES;
  const fetchImpl = options?.fetchImpl ?? fetch;

  const params = new URLSearchParams({
    alt: "media",
    supportsAllDrives: "true",
    key: apiKey,
  });

  const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(id)}?${params.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(url, { signal: controller.signal });
    if (!res.ok) {
      throw await classifyDriveHttpError(res);
    }

    const contentLengthHeader = res.headers.get("content-length");
    if (contentLengthHeader && /^\d+$/.test(contentLengthHeader)) {
      const expected = Number.parseInt(contentLengthHeader, 10);
      if (expected >= maxBytes) {
        controller.abort();
        throw new DriveApiError(
          "TOO_LARGE",
          `File size (${expected} bytes) exceeds ${maxBytes} bytes limit`
        );
      }
    }

    const contentType =
      res.headers.get("content-type") || "application/octet-stream";

    if (!res.body) {
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength >= maxBytes) {
        throw new DriveApiError(
          "TOO_LARGE",
          `File size (${buf.byteLength} bytes) exceeds ${maxBytes} bytes limit`
        );
      }
      return { data: buf, contentType };
    }

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total >= maxBytes) {
        controller.abort();
        throw new DriveApiError(
          "TOO_LARGE",
          `File stream exceeded ${maxBytes} bytes limit`
        );
      }
      chunks.push(value);
    }

    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }

    return { data: merged, contentType };
  } catch (err) {
    if (err instanceof DriveApiError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new DriveApiError(
        "TIMEOUT",
        `Download timed out after ${timeoutMs}ms`
      );
    }
    throw new DriveApiError(
      "NETWORK",
      err instanceof Error ? err.message : "Failed to download file from Drive"
    );
  } finally {
    clearTimeout(timer);
  }
}
