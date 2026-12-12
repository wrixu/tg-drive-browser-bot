# Telegram Google Drive Browser Bot

A fast, stateless TypeScript Telegram bot deployed on **Vercel Serverless Functions** that lets students browse curated university Google Drive folders and download files directly inside Telegram.

## Features

- **Organized Multilingual Catalog (`data/catalog.json`):** 15 academic faculties, 72 specialties, 178 sections, and 5,998 unique Google Drive folder IDs extracted from `links.json` while preserving Arabic, French, and English labels.
- **Interactive Folder Browsing:** Uses Google Drive API v3 (`files.list` with `'folderId' in parents and trashed = false`) via lightweight native `fetch` calls. Automatically resolves Google Drive shortcuts.
- **64-Byte `callback_data` Safe:** Uses compact IDs (`o:<idx>`, `d:<id>`, `f:<id>`, `di:<page>:<idx>`, `bk`, `hm`) and stateless message breadcrumbs so even legacy 73-character Google Drive IDs work without exceeding Telegram's 64-byte `callback_data` limit.
- **Smart File Delivery:**
  - Files **under 45 MB** are fetched from Drive and uploaded directly to chat (`sendPhoto` for JPEG/PNG/WebP ≤ 10 MB, `sendDocument` otherwise) with a temporary `⏳ Downloading...` status message.
  - Files **≥ 45 MB** or native Google Workspace files (Docs/Sheets/Slides) reply with direct Google Drive download/view/export buttons.
- **Fast Search:** Send `/search <keyword>` or type any Arabic/French/English keyword to jump straight to matching specialties and sections.

## Project Structure

```text
├── api/
│   └── webhook.ts           # Vercel serverless webhook handler (/api/webhook)
├── data/
│   └── catalog.json         # Structured university Drive catalog
├── scripts/
│   └── build-catalog.mjs    # Catalog generator from links.json
├── src/
│   ├── bot.ts               # grammY bot commands & callback handlers
│   ├── callbacks.ts         # 64-byte-safe callback codec
│   ├── catalog.ts           # Catalog loader & multilingual search
│   ├── drive.ts             # Google Drive API v3 fetch client
│   ├── types.ts             # Shared TypeScript interfaces
│   └── ui.ts                # Inline keyboards, pagination & breadcrumbs
├── tests/                   # Unit & integration tests
├── .env.example
├── package.json
├── tsconfig.json
└── vercel.json
```

## Environment Variables

Configure these in **Vercel Project Settings → Environment Variables** (see `.env.example`):

- `BOT_TOKEN` — Telegram bot token from `@BotFather`
- `GOOGLE_DRIVE_API_KEY` — Google Drive API v3 key (Drive API enabled in Google Cloud Console)
- `TELEGRAM_WEBHOOK_SECRET` *(optional)* — Random secret string for `X-Telegram-Bot-Api-Secret-Token` verification

## Local Development & Verification

```bash
npm install
npm run typecheck
npm test
```

To regenerate `data/catalog.json` from a local `links.json`:

```bash
node scripts/build-catalog.mjs path/to/links.json
```

## Linking Telegram Webhook

After setting `BOT_TOKEN` and `GOOGLE_DRIVE_API_KEY` on Vercel:

```bash
curl -X POST "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://<YOUR_DEPLOYMENT>.vercel.app/api/webhook"}'
```
