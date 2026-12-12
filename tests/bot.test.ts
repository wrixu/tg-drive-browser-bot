import assert from "node:assert/strict";
import test from "node:test";
import type { Update } from "grammy/types";
import { createBot, type CreateBotOptions, type DriveClient } from "../src/bot.js";
import { DriveApiError } from "../src/drive.js";
import type { ResolvedDriveEntry } from "../src/types.js";

interface ApiCall {
  method: string;
  payload: Record<string, unknown>;
}

const BOT_INFO = {
  id: 999999,
  is_bot: true as const,
  first_name: "TestDriveBot",
  username: "test_drive_bot",
  can_join_groups: true,
  can_read_all_group_messages: false,
  supports_inline_queries: false,
  can_connect_to_business: false,
  has_main_web_app: false,
} as NonNullable<CreateBotOptions["botInfo"]>;

function setupTestBot(driveOverrides: Partial<DriveClient> = {}) {
  const calls: ApiCall[] = [];
  let nextMsgId = 100;

  const mockDrive: DriveClient = {
    openFolderWithMetadata: async (folderId) => ({
      folderName: folderId === "subFolder1" ? "Semestre 1" : "USTHB Archive",
      entries:
        folderId === "subFolder1"
          ? [
              {
                id: "smallPdfId",
                effectiveId: "smallPdfId",
                name: "Cours Algo.pdf",
                mimeType: "application/pdf",
                effectiveMimeType: "application/pdf",
                isFolder: false,
                isShortcut: false,
                sizeBytes: 1024 * 1024,
                webViewLink: "https://drive.google.com/file/d/smallPdfId/view",
              },
            ]
          : [
              {
                id: "subFolder1",
                effectiveId: "subFolder1",
                name: "Semestre 1",
                mimeType: "application/vnd.google-apps.folder",
                effectiveMimeType: "application/vnd.google-apps.folder",
                isFolder: true,
                isShortcut: false,
                sizeBytes: null,
                webViewLink:
                  "https://drive.google.com/drive/folders/subFolder1",
              },
              {
                id: "imgFileId",
                effectiveId: "imgFileId",
                name: "Schedule.png",
                mimeType: "image/png",
                effectiveMimeType: "image/png",
                isFolder: false,
                isShortcut: false,
                sizeBytes: 250_000,
                webViewLink: "https://drive.google.com/file/d/imgFileId/view",
              },
              {
                id: "hugeZipId",
                effectiveId: "hugeZipId",
                name: "Full_Videos.zip",
                mimeType: "application/zip",
                effectiveMimeType: "application/zip",
                isFolder: false,
                isShortcut: false,
                sizeBytes: 60 * 1024 * 1024,
                webViewLink: "https://drive.google.com/file/d/hugeZipId/view",
              },
              {
                id: "gdocId",
                effectiveId: "gdocId",
                name: "Syllabus",
                mimeType: "application/vnd.google-apps.document",
                effectiveMimeType: "application/vnd.google-apps.document",
                isFolder: false,
                isShortcut: false,
                sizeBytes: null,
                webViewLink: "https://docs.google.com/document/d/gdocId/edit",
              },
            ],
    }),
    getFileMetadata: async (fileId): Promise<ResolvedDriveEntry> => {
      if (fileId === "smallPdfId") {
        return {
          id: "smallPdfId",
          effectiveId: "smallPdfId",
          name: "Cours Algo.pdf",
          mimeType: "application/pdf",
          effectiveMimeType: "application/pdf",
          isFolder: false,
          isShortcut: false,
          sizeBytes: 1024 * 1024,
          webViewLink: "https://drive.google.com/file/d/smallPdfId/view",
        };
      }
      if (fileId === "imgFileId") {
        return {
          id: "imgFileId",
          effectiveId: "imgFileId",
          name: "Schedule.png",
          mimeType: "image/png",
          effectiveMimeType: "image/png",
          isFolder: false,
          isShortcut: false,
          sizeBytes: 250_000,
          webViewLink: "https://drive.google.com/file/d/imgFileId/view",
        };
      }
      if (fileId === "hugeZipId") {
        return {
          id: "hugeZipId",
          effectiveId: "hugeZipId",
          name: "Full_Videos.zip",
          mimeType: "application/zip",
          effectiveMimeType: "application/zip",
          isFolder: false,
          isShortcut: false,
          sizeBytes: 60 * 1024 * 1024,
          webViewLink: "https://drive.google.com/file/d/hugeZipId/view",
        };
      }
      if (fileId === "gdocId") {
        return {
          id: "gdocId",
          effectiveId: "gdocId",
          name: "Syllabus",
          mimeType: "application/vnd.google-apps.document",
          effectiveMimeType: "application/vnd.google-apps.document",
          isFolder: false,
          isShortcut: false,
          sizeBytes: null,
          webViewLink: "https://docs.google.com/document/d/gdocId/edit",
        };
      }
      throw new DriveApiError("NOT_FOUND", "Not found", 404);
    },
    downloadFileBytes: async () => ({
      data: new Uint8Array([37, 80, 68, 70]),
      contentType: "application/pdf",
    }),
    ...driveOverrides,
  };

  const bot = createBot("123:test", {
    botInfo: BOT_INFO,
    driveApiKey: "fake-key",
    driveClient: mockDrive,
  });

  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    if (method === "sendMessage" || method === "sendDocument" || method === "sendPhoto") {
      return {
        ok: true,
        result: {
          message_id: ++nextMsgId,
          date: 1700000000,
          chat: { id: 1, type: "private", first_name: "Student" },
          text: (payload as { text?: string }).text ?? "",
        },
      } as never;
    }
    return { ok: true, result: true } as never;
  });

  return { bot, calls };
}

function makeTextUpdate(text: string, updateId = 1): Update {
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      date: 1700000000,
      chat: { id: 1, type: "private", first_name: "Student" },
      from: { id: 1, is_bot: false, first_name: "Student" },
      text,
      entities: text.startsWith("/")
        ? [{ offset: 0, length: text.split(" ")[0]!.length, type: "bot_command" }]
        : undefined,
    },
  };
}

function makeCallbackUpdate(
  data: string,
  messageText = "Menu",
  entities?: NonNullable<Update["message"]>["entities"],
  updateId = 2
): Update {
  return {
    update_id: updateId,
    callback_query: {
      id: `cb_${updateId}`,
      from: { id: 1, is_bot: false, first_name: "Student" },
      chat_instance: "inst1",
      data,
      message: {
        message_id: 50,
        date: 1700000000,
        chat: { id: 1, type: "private", first_name: "Student" },
        text: messageText,
        entities,
      },
    },
  };
}

test("/start displays paginated top-level categories", async () => {
  const { bot, calls } = setupTestBot();
  await bot.handleUpdate(makeTextUpdate("/start"));

  const sent = calls.find((c) => c.method === "sendMessage");
  assert.ok(sent);
  const markup = sent.payload.reply_markup as {
    inline_keyboard: Array<Array<{ text: string; callback_data?: string }>>;
  };
  assert.ok(markup.inline_keyboard.length >= 8);
  assert.ok(
    markup.inline_keyboard.some((row) =>
      row.some((b) => b.callback_data === "m:1")
    )
  );
});

test("/search and plain text queries jump directly to matching folders", async () => {
  const { bot, calls } = setupTestBot();
  await bot.handleUpdate(makeTextUpdate("/search IA", 1));
  await bot.handleUpdate(makeTextUpdate("علم النفس", 2));

  const searchMsgs = calls.filter((c) => c.method === "sendMessage");
  assert.equal(searchMsgs.length, 2);
  assert.match(String(searchMsgs[0]!.payload.text), /Search:/);
  assert.match(String(searchMsgs[1]!.payload.text), /Search:/);
});

test("folder browsing edits message in-place and Back pops breadcrumbs back to catalog section", async () => {
  const { bot, calls } = setupTestBot();

  // Open catalog item 0
  await bot.handleUpdate(makeCallbackUpdate("o:0", "Section", undefined, 10));
  const edit1 = calls.find((c) => c.method === "editMessageText");
  assert.ok(edit1);
  const text1 = String(edit1.payload.text);
  assert.match(text1, /USTHB Archive/);

  // Simulate Telegram returning the edited message with HTML parsed into text_link entities
  const visibleLinkText = "Drive #01 (USTHB Archive)";
  const mockMsgText = `📁 ${visibleLinkText}\n📍 ${visibleLinkText}`;
  const entities1 = [
    {
      type: "text_link" as const,
      offset: mockMsgText.lastIndexOf(visibleLinkText),
      length: visibleLinkText.length,
      url: "https://drive.google.com/drive/folders/16K-Te234567890#c=k:0:0",
    },
  ];

  // Navigate into subFolder1
  calls.length = 0;
  await bot.handleUpdate(
    makeCallbackUpdate("d:subFolder1", mockMsgText, entities1, 11)
  );
  const edit2 = calls.find((c) => c.method === "editMessageText");
  assert.ok(edit2);
  assert.match(String(edit2.payload.text), /Semestre 1/);

  // Simulate Back from subFolder1 -> should go back to root folder (16K-Te234567890)
  const subText = "Semestre 1";
  const mockSubMsg = `📁 Semestre 1\n📍 ${visibleLinkText} › ${subText}`;
  const entities2 = [
    {
      type: "text_link" as const,
      offset: mockSubMsg.indexOf(visibleLinkText),
      length: visibleLinkText.length,
      url: "https://drive.google.com/drive/folders/16K-Te234567890#c=k:0:0",
    },
    {
      type: "text_link" as const,
      offset: mockSubMsg.indexOf(subText),
      length: subText.length,
      url: "https://drive.google.com/drive/folders/subFolder1",
    },
  ];

  calls.length = 0;
  await bot.handleUpdate(makeCallbackUpdate("bk", mockSubMsg, entities2, 12));
  const editBack1 = calls.find((c) => c.method === "editMessageText");
  assert.ok(editBack1);
  assert.match(String(editBack1.payload.text), /USTHB Archive/);

  // Simulate Back from root catalog folder -> should go back to Catalog Section k:0:0
  calls.length = 0;
  await bot.handleUpdate(makeCallbackUpdate("bk", mockMsgText, entities1, 13));
  const editBack2 = calls.find((c) => c.method === "editMessageText");
  assert.ok(editBack2);
  assert.match(String(editBack2.payload.text), /Select a Google Drive folder/);
});

test("smart file delivery handles <45MB documents, photos, >=45MB links, Workspace docs, and timeouts", async () => {
  const { bot, calls } = setupTestBot();

  // 1. Small PDF -> sendDocument + status message + deleteMessage
  await bot.handleUpdate(makeCallbackUpdate("f:smallPdfId", "Folder", undefined, 20));
  assert.ok(calls.some((c) => c.method === "sendDocument"));
  assert.ok(calls.some((c) => c.method === "deleteMessage"));

  // 2. Small PNG -> sendPhoto
  calls.length = 0;
  await bot.handleUpdate(makeCallbackUpdate("f:imgFileId", "Folder", undefined, 21));
  assert.ok(calls.some((c) => c.method === "sendPhoto"));

  // 3. Large >=45MB file -> direct Drive button, no sendDocument
  calls.length = 0;
  await bot.handleUpdate(makeCallbackUpdate("f:hugeZipId", "Folder", undefined, 22));
  assert.equal(calls.some((c) => c.method === "sendDocument"), false);
  const largeMsg = calls.find((c) => c.method === "sendMessage");
  assert.ok(largeMsg);
  assert.match(String(largeMsg.payload.text), /45 MB/);

  // 4. Google Doc -> direct View & Export PDF buttons
  calls.length = 0;
  await bot.handleUpdate(makeCallbackUpdate("f:gdocId", "Folder", undefined, 23));
  const docMsg = calls.find((c) => c.method === "sendMessage");
  assert.ok(docMsg);
  assert.match(String(docMsg.payload.text), /Google Docs/);

  // 5. Timeout during download -> edits status message with direct Drive fallback
  const timeoutBot = setupTestBot({
    downloadFileBytes: async () => {
      throw new DriveApiError("TIMEOUT", "Timed out");
    },
  });
  await timeoutBot.bot.handleUpdate(
    makeCallbackUpdate("f:smallPdfId", "Folder", undefined, 24)
  );
  const fallbackEdit = timeoutBot.calls.find(
    (c) => c.method === "editMessageText"
  );
  assert.ok(fallbackEdit);
  assert.match(String(fallbackEdit.payload.text), /download it directly/i);
});
