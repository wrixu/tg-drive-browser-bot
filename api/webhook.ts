import type { VercelRequest, VercelResponse } from "@vercel/node";
import { webhookCallback } from "grammy";
import type { Update } from "grammy/types";
import { createBot } from "../src/bot.js";
import { getCatalog } from "../src/catalog.js";

const SECRET_HEADER = "x-telegram-bot-api-secret-token";

async function readRequestJson(req: VercelRequest): Promise<Update> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") {
      return JSON.parse(req.body) as Update;
    }
    return req.body as Update;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return (raw ? JSON.parse(raw) : {}) as Update;
}

const vercelAdapter = (req: VercelRequest, res: VercelResponse) => {
  const rawHeader = req.headers[SECRET_HEADER];
  const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

  return {
    get update() {
      return readRequestJson(req);
    },
    header,
    end: () => {
      if (!res.writableEnded) {
        res.status(200).end();
      }
    },
    respond: (json: string) => {
      if (!res.writableEnded) {
        res.status(200).setHeader("Content-Type", "application/json").send(json);
      }
    },
    unauthorized: () => {
      if (!res.writableEnded) {
        res.status(401).send("secret token is wrong");
      }
    },
    handlerReturn: undefined,
  };
};

let cachedToken = "";
let cachedSecret = "";
let cachedHandler:
  | ((req: VercelRequest, res: VercelResponse) => Promise<unknown>)
  | null = null;

function getWebhookHandler(botToken: string, secretToken?: string) {
  if (
    cachedHandler &&
    cachedToken === botToken &&
    cachedSecret === (secretToken ?? "")
  ) {
    return cachedHandler;
  }

  const bot = createBot(botToken, {
    driveApiKey: process.env.GOOGLE_DRIVE_API_KEY,
  });

  const cb = webhookCallback(bot, vercelAdapter, {
    timeoutMilliseconds: 55_000,
    onTimeout: "return",
    secretToken: secretToken || undefined,
  });
  cachedHandler = async (req: VercelRequest, res: VercelResponse) => {
    await cb(req, res);
  };
  cachedToken = botToken;
  cachedSecret = secretToken ?? "";
  return cachedHandler;
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (req.method === "GET") {
    const catalog = getCatalog();
    res.status(200).json({
      ok: true,
      service: "tg-drive-browser-bot",
      endpoint: "/api/webhook",
      configured: {
        botToken: Boolean(process.env.BOT_TOKEN?.trim()),
        googleDriveApiKey: Boolean(process.env.GOOGLE_DRIVE_API_KEY?.trim()),
        webhookSecret: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET?.trim()),
      },
      catalog: catalog.stats,
    });
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  const botToken = process.env.BOT_TOKEN?.trim();
  if (!botToken) {
    res.status(500).json({
      ok: false,
      error: "BOT_TOKEN environment variable is not set on Vercel.",
    });
    return;
  }

  try {
    const handleUpdate = getWebhookHandler(
      botToken,
      process.env.TELEGRAM_WEBHOOK_SECRET?.trim()
    );
    await handleUpdate(req, res);
  } catch (err) {
    console.error("Webhook handler error:", err);
    if (!res.writableEnded) {
      res.status(500).json({ ok: false, error: "Failed to process update" });
    }
  }
}
