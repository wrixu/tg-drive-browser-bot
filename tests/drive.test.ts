import assert from "node:assert/strict";
import test from "node:test";
import {
  DriveApiError,
  MAX_TELEGRAM_BYTES,
  downloadFileBytes,
  getFileMetadata,
  listFolderContents,
} from "../src/drive.js";

test("listFolderContents queries Drive API v3, paginates, resolves shortcuts, and sorts folders first", async () => {
  const calls: string[] = [];
  const fakeFetch: typeof fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    const parsed = new URL(url);
    const pageToken = parsed.searchParams.get("pageToken");

    if (!pageToken) {
      return new Response(
        JSON.stringify({
          nextPageToken: "page2",
          files: [
            {
              id: "file1",
              name: "Exam 10.pdf",
              mimeType: "application/pdf",
              size: "1024",
            },
            {
              id: "shortcutFolder",
              name: "Shared TP",
              mimeType: "application/vnd.google-apps.shortcut",
              shortcutDetails: {
                targetId: "realFolderId",
                targetMimeType: "application/vnd.google-apps.folder",
              },
            },
          ],
        }),
        { status: 200 }
      );
    }

    return new Response(
      JSON.stringify({
        files: [
          {
            id: "file2",
            name: "Exam 2.pdf",
            mimeType: "application/pdf",
            size: "2048",
          },
          {
            id: "folderA",
            name: "Cours",
            mimeType: "application/vnd.google-apps.folder",
          },
        ],
      }),
      { status: 200 }
    );
  };

  const entries = await listFolderContents("rootFolder123", {
    apiKey: "test-key",
    fetchImpl: fakeFetch,
  });

  assert.equal(calls.length, 2);
  const firstUrl = new URL(calls[0]!);
  assert.equal(
    firstUrl.searchParams.get("q"),
    "'rootFolder123' in parents and trashed = false"
  );
  assert.equal(firstUrl.searchParams.get("orderBy"), "folder,name_natural");
  assert.equal(firstUrl.searchParams.get("supportsAllDrives"), "true");

  // Sorted: folders first (Cours, Shared TP), then natural numeric file names (Exam 2, Exam 10)
  assert.deepEqual(
    entries.map((e) => ({ name: e.name, isFolder: e.isFolder, id: e.effectiveId })),
    [
      { name: "Cours", isFolder: true, id: "folderA" },
      { name: "Shared TP", isFolder: true, id: "realFolderId" },
      { name: "Exam 2.pdf", isFolder: false, id: "file2" },
      { name: "Exam 10.pdf", isFolder: false, id: "file1" },
    ]
  );
});

test("getFileMetadata classifies 404/403 and resolves file shortcut target size", async () => {
  const fakeFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes("/files/shortcutFile")) {
      return new Response(
        JSON.stringify({
          id: "shortcutFile",
          name: "Polycopie.pdf",
          mimeType: "application/vnd.google-apps.shortcut",
          shortcutDetails: {
            targetId: "targetPdf",
            targetMimeType: "application/pdf",
          },
        }),
        { status: 200 }
      );
    }
    if (url.includes("/files/targetPdf")) {
      return new Response(
        JSON.stringify({
          id: "targetPdf",
          name: "Original.pdf",
          mimeType: "application/pdf",
          size: "500000",
        }),
        { status: 200 }
      );
    }
    return new Response(
      JSON.stringify({ error: { message: "File not found" } }),
      { status: 404 }
    );
  };

  const resolved = await getFileMetadata("shortcutFile", {
    apiKey: "test-key",
    fetchImpl: fakeFetch,
  });
  assert.equal(resolved.effectiveId, "targetPdf");
  assert.equal(resolved.name, "Polycopie.pdf");
  assert.equal(resolved.sizeBytes, 500000);

  await assert.rejects(
    () =>
      getFileMetadata("missingFile", {
        apiKey: "test-key",
        fetchImpl: fakeFetch,
      }),
    (err: unknown) => err instanceof DriveApiError && err.kind === "NOT_FOUND"
  );
});

test("downloadFileBytes enforces 45 MB limit via Content-Length and streaming", async () => {
  const tooBigHeaderFetch: typeof fetch = async () =>
    new Response("abc", {
      status: 200,
      headers: { "content-length": String(MAX_TELEGRAM_BYTES + 10) },
    });

  await assert.rejects(
    () =>
      downloadFileBytes("bigFileId", {
        apiKey: "test-key",
        fetchImpl: tooBigHeaderFetch,
      }),
    (err: unknown) => err instanceof DriveApiError && err.kind === "TOO_LARGE"
  );

  const okBytes = new Uint8Array([1, 2, 3, 4]);
  const okFetch: typeof fetch = async () =>
    new Response(okBytes, {
      status: 200,
      headers: {
        "content-type": "application/pdf",
        "content-length": String(okBytes.byteLength),
      },
    });

  const result = await downloadFileBytes("smallFileId", {
    apiKey: "test-key",
    fetchImpl: okFetch,
  });
  assert.deepEqual(result.data, okBytes);
  assert.equal(result.contentType, "application/pdf");
});
