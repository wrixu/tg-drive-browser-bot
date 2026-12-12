import {
  Bot,
  type BotConfig,
  GrammyError,
  InputFile,
  type Context,
} from "grammy";
import {
  CB_HOME,
  parseCallbackData,
  type ParsedCallback,
} from "./callbacks.js";
import {
  getCatalogItem,
  getSection,
  getSpecialty,
  searchCatalog,
} from "./catalog.js";
import {
  DriveApiError,
  MAX_TELEGRAM_BYTES,
  MAX_TELEGRAM_PHOTO_BYTES,
  downloadFileBytes,
  getDriveWebViewUrl,
  getFileMetadata,
  isGoogleWorkspaceFile,
  isTelegramPhotoMime,
  openFolderWithMetadata,
} from "./drive.js";
import type { BreadcrumbNode, ResolvedDriveEntry } from "./types.js";
import {
  DRIVE_PAGE_SIZE,
  SECTION_PAGE_SIZE,
  buildExternalFileKeyboard,
  escapeHtml,
  extractSearchQueryFromMessage,
  formatBytes,
  parseBreadcrumbsFromMessage,
  renderCategoryView,
  renderDriveFolderView,
  renderMainMenu,
  renderSearchResults,
  renderSectionView,
  renderSpecialtyView,
  type RenderedView,
} from "./ui.js";

export interface DriveClient {
  openFolderWithMetadata: typeof openFolderWithMetadata;
  getFileMetadata: typeof getFileMetadata;
  downloadFileBytes: typeof downloadFileBytes;
}

export interface CreateBotOptions {
  driveApiKey?: string;
  driveClient?: DriveClient;
  botInfo?: BotConfig<Context>["botInfo"];
}

const DEFAULT_DRIVE_CLIENT: DriveClient = {
  openFolderWithMetadata,
  getFileMetadata,
  downloadFileBytes,
};

async function safeAnswerCallback(
  ctx: Context,
  text?: string,
  showAlert = false
): Promise<void> {
  if (!ctx.callbackQuery) return;
  try {
    await ctx.answerCallbackQuery({ text, show_alert: showAlert });
  } catch {
    // Ignore expired callback query errors
  }
}

async function editOrReply(ctx: Context, view: RenderedView): Promise<void> {
  if (ctx.callbackQuery?.message) {
    try {
      await ctx.editMessageText(view.text, {
        parse_mode: "HTML",
        reply_markup: view.keyboard,
        link_preview_options: { is_disabled: true },
      });
      return;
    } catch (err) {
      if (
        err instanceof GrammyError &&
        err.description.includes("message is not modified")
      ) {
        return;
      }
      // Fall through to reply if message cannot be edited (e.g. too old)
    }
  }

  await ctx.reply(view.text, {
    parse_mode: "HTML",
    reply_markup: view.keyboard,
    link_preview_options: { is_disabled: true },
  });
}

function formatDriveErrorMessage(err: unknown, folderId?: string): string {
  const driveUrl = folderId ? getDriveWebViewUrl(folderId, true) : null;
  const linkNote = driveUrl
    ? `\n\n🔗 You can still try opening it directly: <a href="${driveUrl}">Open in Google Drive</a>`
    : "";

  if (err instanceof DriveApiError) {
    switch (err.kind) {
      case "MISSING_API_KEY":
        return `⚠️ <b>Google Drive API key is not configured.</b>\nAsk the bot admin to set <code>GOOGLE_DRIVE_API_KEY</code> in Vercel Environment Variables.${linkNote}`;
      case "BAD_API_KEY":
        return `⚠️ <b>Invalid Google Drive API key.</b>\nVerify <code>GOOGLE_DRIVE_API_KEY</code> in Vercel settings.${linkNote}`;
      case "NOT_FOUND":
        return `❌ <b>Folder not found on Google Drive.</b>\nIt may have been deleted or moved.${linkNote}`;
      case "FORBIDDEN":
        return `🔒 <b>Access denied.</b>\nThis Google Drive folder is private or requires permission.${linkNote}`;
      case "RATE_LIMIT":
        return `⏳ <b>Google Drive rate limit reached.</b>\nPlease try again in a few seconds.${linkNote}`;
      case "TIMEOUT":
        return `⌛ <b>Google Drive took too long to respond.</b>\nPlease try again.${linkNote}`;
      default:
        return `⚠️ <b>Google Drive error:</b> ${escapeHtml(err.message)}${linkNote}`;
    }
  }

  return `⚠️ <b>Unexpected error accessing Google Drive.</b>${linkNote}`;
}

function workspaceTypeLabel(mimeType: string): string {
  switch (mimeType) {
    case "application/vnd.google-apps.document":
      return "Google Docs";
    case "application/vnd.google-apps.spreadsheet":
      return "Google Sheets";
    case "application/vnd.google-apps.presentation":
      return "Google Slides";
    case "application/vnd.google-apps.form":
      return "Google Forms";
    case "application/vnd.google-apps.drawing":
      return "Google Drawing";
    default:
      return "Google Workspace File";
  }
}

export function createBot(token: string, options: CreateBotOptions = {}): Bot {
  const bot = new Bot(token, options.botInfo ? { botInfo: options.botInfo } : undefined);
  const drive = options.driveClient ?? DEFAULT_DRIVE_CLIENT;
  const driveApiKey = options.driveApiKey;

  async function renderFolderIntoMessage(
    ctx: Context,
    breadcrumbs: BreadcrumbNode[],
    page: number,
    contextSubtitle?: string
  ): Promise<void> {
    const current = breadcrumbs[breadcrumbs.length - 1]!;
    try {
      const { folderName, entries } = await drive.openFolderWithMetadata(
        current.folderId,
        { apiKey: driveApiKey }
      );

      // Enrich the last breadcrumb with the real Google Drive folder title if available
      const updatedTrail = breadcrumbs.map((b, idx) =>
        idx === breadcrumbs.length - 1 &&
        folderName &&
        (b.name.startsWith("Drive #") || b.name.startsWith("Part "))
          ? { ...b, name: `${b.name} (${folderName})` }
          : idx === breadcrumbs.length - 1 && folderName && b.name === "Folder"
            ? { ...b, name: folderName }
            : b
      );

      const view = renderDriveFolderView({
        breadcrumbs: updatedTrail,
        entries,
        requestedPage: page,
        contextSubtitle,
      });
      await editOrReply(ctx, view);
    } catch (err) {
      const { InlineKeyboard } = await import("grammy");
      const kb = new InlineKeyboard()
        .url("🔗 Open in Drive", getDriveWebViewUrl(current.folderId, true))
        .row();
      const firstBack = breadcrumbs[0]?.backRef;
      if (breadcrumbs.length > 1) {
        kb.text("🔙 Back", "bk");
      } else if (firstBack) {
        kb.text("🔙 Back", firstBack);
      }
      kb.text("🏠 Home", CB_HOME);

      await editOrReply(ctx, {
        text: formatDriveErrorMessage(err, current.folderId),
        keyboard: kb,
      });
    }
  }

  async function handleFileDelivery(
    ctx: Context,
    fileId: string
  ): Promise<void> {
    let entry: ResolvedDriveEntry;
    try {
      entry = await drive.getFileMetadata(fileId, { apiKey: driveApiKey });
    } catch (err) {
      await safeAnswerCallback(ctx, "Could not fetch file info", true);
      await ctx.reply(formatDriveErrorMessage(err, fileId), {
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
      });
      return;
    }

    // Handle shortcuts that point to folders
    if (entry.isFolder) {
      const existingTrail = parseBreadcrumbsFromMessage(
        ctx.callbackQuery?.message
      );
      const nextTrail: BreadcrumbNode[] = [
        ...existingTrail,
        { folderId: entry.effectiveId, name: entry.name },
      ];
      await safeAnswerCallback(ctx);
      await renderFolderIntoMessage(ctx, nextTrail, 0);
      return;
    }

    const sizeLabel = formatBytes(entry.sizeBytes);
    const sizeText = sizeLabel ? ` (${sizeLabel})` : "";

    // Native Google Workspace files cannot be downloaded directly as raw binary via alt=media
    if (isGoogleWorkspaceFile(entry.effectiveMimeType)) {
      await safeAnswerCallback(ctx);
      const typeLabel = workspaceTypeLabel(entry.effectiveMimeType);
      await ctx.reply(
        `📄 <b>${escapeHtml(entry.name)}</b>\nℹ️ Type: <i>${typeLabel}</i>\n\nGoogle Workspace files can be viewed online or exported as PDF:`,
        {
          parse_mode: "HTML",
          reply_markup: buildExternalFileKeyboard(entry),
          link_preview_options: { is_disabled: true },
        }
      );
      return;
    }

    // Files >= 45 MB exceed Telegram's 50 MB Bot API upload limit (with safety margin)
    if (entry.sizeBytes !== null && entry.sizeBytes >= MAX_TELEGRAM_BYTES) {
      await safeAnswerCallback(ctx);
      await ctx.reply(
        `📦 <b>${escapeHtml(entry.name)}</b>\n📏 Size: <b>${escapeHtml(sizeLabel)}</b>\n\n⚠️ This file exceeds Telegram's 45 MB direct bot delivery limit. Use the buttons below to download directly from Google Drive:`,
        {
          parse_mode: "HTML",
          reply_markup: buildExternalFileKeyboard(entry),
          link_preview_options: { is_disabled: true },
        }
      );
      return;
    }

    // Under 45 MB: download from Drive and deliver in chat
    await safeAnswerCallback(ctx, "⏳ Downloading...");
    const statusMsg = await ctx.reply(
      `⏳ Downloading <b>${escapeHtml(entry.name)}</b>${escapeHtml(sizeText)}...`,
      { parse_mode: "HTML" }
    );

    const preferPhoto =
      isTelegramPhotoMime(entry.effectiveMimeType) &&
      (entry.sizeBytes === null || entry.sizeBytes <= MAX_TELEGRAM_PHOTO_BYTES);

    await ctx
      .replyWithChatAction(preferPhoto ? "upload_photo" : "upload_document")
      .catch(() => {});

    try {
      const { data } = await drive.downloadFileBytes(entry.effectiveId, {
        apiKey: driveApiKey,
        timeoutMs: 35_000,
        maxBytes: MAX_TELEGRAM_BYTES,
      });

      const caption = `📄 <b>${escapeHtml(entry.name)}</b>${sizeLabel ? `\n📏 ${escapeHtml(sizeLabel)}` : ""}`;
      const inputFile = new InputFile(data, entry.name);

      if (preferPhoto && data.byteLength <= MAX_TELEGRAM_PHOTO_BYTES) {
        try {
          await ctx.replyWithPhoto(inputFile, {
            caption,
            parse_mode: "HTML",
          });
        } catch {
          // Fallback to document if Telegram rejects image dimensions or format
          await ctx.replyWithDocument(new InputFile(data, entry.name), {
            caption,
            parse_mode: "HTML",
          });
        }
      } else {
        await ctx.replyWithDocument(inputFile, {
          caption,
          parse_mode: "HTML",
        });
      }

      await ctx.api
        .deleteMessage(statusMsg.chat.id, statusMsg.message_id)
        .catch(() => {});
    } catch (err) {
      const isTooLarge =
        err instanceof DriveApiError && err.kind === "TOO_LARGE";
      const isTimeout = err instanceof DriveApiError && err.kind === "TIMEOUT";

      const reason = isTooLarge
        ? "⚠️ This file exceeds Telegram's 45 MB direct bot limit."
        : isTimeout
          ? "⌛ Download took too long for serverless delivery."
          : `⚠️ Direct upload failed (${escapeHtml(err instanceof Error ? err.message : "unknown error")}).`;

      await ctx.api
        .editMessageText(
          statusMsg.chat.id,
          statusMsg.message_id,
          `📦 <b>${escapeHtml(entry.name)}</b>${escapeHtml(sizeText)}\n\n${reason}\nYou can download it directly from Google Drive:`,
          {
            parse_mode: "HTML",
            reply_markup: buildExternalFileKeyboard(entry),
            link_preview_options: { is_disabled: true },
          }
        )
        .catch(() => {});
    }
  }

  async function resolveIndexedEntryFromCurrentFolder(
    ctx: Context,
    page: number,
    indexOnPage: number
  ): Promise<{
    breadcrumbs: BreadcrumbNode[];
    entry: ResolvedDriveEntry | null;
  }> {
    const trail = parseBreadcrumbsFromMessage(ctx.callbackQuery?.message);
    const current = trail[trail.length - 1];
    if (!current) return { breadcrumbs: trail, entry: null };

    const { entries } = await drive.openFolderWithMetadata(current.folderId, {
      apiKey: driveApiKey,
    });
    const entry = entries[page * DRIVE_PAGE_SIZE + indexOnPage] ?? null;
    return { breadcrumbs: trail, entry };
  }

  async function dispatchCallback(
    ctx: Context,
    parsed: ParsedCallback
  ): Promise<void> {
    switch (parsed.type) {
      case "noop":
        await safeAnswerCallback(ctx);
        return;

      case "home":
      case "menu": {
        await safeAnswerCallback(ctx);
        const page = parsed.type === "menu" ? parsed.page : 0;
        await editOrReply(ctx, renderMainMenu(page));
        return;
      }

      case "category": {
        const view = renderCategoryView(parsed.catIdx, parsed.page);
        if (!view) {
          await safeAnswerCallback(ctx, "Category not found.", true);
          return;
        }
        await safeAnswerCallback(ctx);
        await editOrReply(ctx, view);
        return;
      }

      case "specialty": {
        const view = renderSpecialtyView(parsed.specIdx, parsed.page);
        if (!view) {
          await safeAnswerCallback(ctx, "Specialty not found.", true);
          return;
        }
        await safeAnswerCallback(ctx);
        await editOrReply(ctx, view);
        return;
      }

      case "section": {
        const view = renderSectionView(parsed.secIdx, parsed.page);
        if (!view) {
          await safeAnswerCallback(ctx, "Section not found.", true);
          return;
        }
        await safeAnswerCallback(ctx);
        await editOrReply(ctx, view);
        return;
      }

      case "catalogItem": {
        const item = getCatalogItem(parsed.itemIdx);
        if (!item) {
          await safeAnswerCallback(ctx, "Catalog item not found.", true);
          return;
        }

        if (item.kind === "file") {
          await handleFileDelivery(ctx, item.driveId);
          return;
        }

        const sec = getSection(item.secIdx);
        const sp = getSpecialty(item.specIdx);
        const posInSec = sec ? sec.itemIndices.indexOf(item.idx) : 0;
        const secPage =
          posInSec >= 0 ? Math.floor(posInSec / SECTION_PAGE_SIZE) : 0;

        const trail: BreadcrumbNode[] = [
          {
            folderId: item.driveId,
            name: item.label,
            backRef: `k:${item.secIdx}:${secPage}`,
          },
        ];

        await safeAnswerCallback(ctx, "📂 Opening Drive folder...");
        const contextSubtitle = sp && sec ? `${sp.indexLabel} · ${sec.title}` : undefined;
        await renderFolderIntoMessage(ctx, trail, 0, contextSubtitle);
        return;
      }

      case "folderDirect": {
        const existingTrail = parseBreadcrumbsFromMessage(
          ctx.callbackQuery?.message
        );
        const nextTrail: BreadcrumbNode[] = [
          ...existingTrail,
          { folderId: parsed.folderId, name: "Folder" },
        ];
        await safeAnswerCallback(ctx, "📂 Loading folder...");
        await renderFolderIntoMessage(ctx, nextTrail, 0);
        return;
      }

      case "folderIndex": {
        await safeAnswerCallback(ctx, "📂 Loading folder...");
        const { breadcrumbs, entry } =
          await resolveIndexedEntryFromCurrentFolder(
            ctx,
            parsed.page,
            parsed.indexOnPage
          );
        if (!entry) {
          await ctx.reply("⚠️ Folder item expired. Please reopen the folder.");
          return;
        }
        if (!entry.isFolder) {
          await handleFileDelivery(ctx, entry.effectiveId);
          return;
        }
        await renderFolderIntoMessage(
          ctx,
          [...breadcrumbs, { folderId: entry.effectiveId, name: entry.name }],
          0
        );
        return;
      }

      case "drivePage": {
        const trail = parseBreadcrumbsFromMessage(ctx.callbackQuery?.message);
        if (trail.length === 0) {
          await safeAnswerCallback(ctx);
          await editOrReply(ctx, renderMainMenu(0));
          return;
        }
        await safeAnswerCallback(ctx);
        await renderFolderIntoMessage(ctx, trail, parsed.page);
        return;
      }

      case "back": {
        const trail = parseBreadcrumbsFromMessage(ctx.callbackQuery?.message);
        if (trail.length > 1) {
          await safeAnswerCallback(ctx);
          await renderFolderIntoMessage(ctx, trail.slice(0, -1), 0);
          return;
        }
        if (trail.length === 1 && trail[0]?.backRef) {
          const backTarget = parseCallbackData(trail[0].backRef);
          if (backTarget.type !== "back" && backTarget.type !== "unknown") {
            await dispatchCallback(ctx, backTarget);
            return;
          }
        }
        await safeAnswerCallback(ctx);
        await editOrReply(ctx, renderMainMenu(0));
        return;
      }

      case "fileDirect": {
        await handleFileDelivery(ctx, parsed.fileId);
        return;
      }

      case "fileIndex": {
        const { entry } = await resolveIndexedEntryFromCurrentFolder(
          ctx,
          parsed.page,
          parsed.indexOnPage
        );
        if (!entry) {
          await safeAnswerCallback(
            ctx,
            "Item expired. Please refresh the folder.",
            true
          );
          return;
        }
        await handleFileDelivery(ctx, entry.effectiveId);
        return;
      }

      case "searchPage": {
        const query = extractSearchQueryFromMessage(ctx.callbackQuery?.message);
        if (!query) {
          await safeAnswerCallback(ctx, "Search session expired.", true);
          return;
        }
        await safeAnswerCallback(ctx);
        const hits = searchCatalog(query);
        await editOrReply(ctx, renderSearchResults(query, hits, parsed.page));
        return;
      }

      case "unknown":
        await safeAnswerCallback(ctx, "Unsupported action.", false);
    }
  }

  bot.command("start", async (ctx) => {
    const view = renderMainMenu(0);
    await ctx.reply(view.text, {
      parse_mode: "HTML",
      reply_markup: view.keyboard,
      link_preview_options: { is_disabled: true },
    });
  });

  bot.command("help", async (ctx) => {
    await ctx.reply(
      [
        "📖 <b>How to use this bot</b>",
        "",
        "• /start — Browse all faculties and specialties",
        "• <code>/search &lt;keyword&gt;</code> — Jump straight to a specialty or section (Arabic, French, or English)",
        "• Or simply send any keyword (e.g. <code>informatique</code>, <code>IA</code>, <code>حقوق</code>, <code>médecine</code>)",
        "",
        "📁 Inside any Google Drive folder you can open subfolders, browse pages, or tap a file to download it directly in Telegram (files ≥ 45 MB and Google Docs/Sheets/Slides provide a direct Google Drive link).",
      ].join("\n"),
      { parse_mode: "HTML", link_preview_options: { is_disabled: true } }
    );
  });

  bot.command("search", async (ctx) => {
    const query = ctx.match.trim();
    if (!query) {
      await ctx.reply(
        "🔍 Usage: <code>/search &lt;keyword&gt;</code>\nExample: <code>/search informatique</code> or <code>/search علم النفس</code>",
        { parse_mode: "HTML" }
      );
      return;
    }
    const hits = searchCatalog(query);
    const view = renderSearchResults(query, hits, 0);
    await ctx.reply(view.text, {
      parse_mode: "HTML",
      reply_markup: view.keyboard,
      link_preview_options: { is_disabled: true },
    });
  });

  bot.on("callback_query:data", async (ctx) => {
    const parsed = parseCallbackData(ctx.callbackQuery.data);
    await dispatchCallback(ctx, parsed);
  });

  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text.trim();
    if (!text || text.startsWith("/")) return;
    const hits = searchCatalog(text);
    const view = renderSearchResults(text, hits, 0);
    await ctx.reply(view.text, {
      parse_mode: "HTML",
      reply_markup: view.keyboard,
      link_preview_options: { is_disabled: true },
    });
  });

  bot.catch(async (err) => {
    console.error("Bot error:", err.error);
    await safeAnswerCallback(err.ctx, "An error occurred. Please try again.");
  });

  return bot;
}
