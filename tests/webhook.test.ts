import assert from "node:assert/strict";
import test from "node:test";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import handler from "../api/webhook.js";

function createMockResponse() {
  let statusCode = 200;
  let body: unknown = null;
  const headers: Record<string, string> = {};
  const res = {
    writableEnded: false,
    status(code: number) {
      statusCode = code;
      return res;
    },
    setHeader(name: string, value: string) {
      headers[name.toLowerCase()] = value;
      return res;
    },
    json(data: unknown) {
      body = data;
      res.writableEnded = true;
      return res;
    },
    send(data: unknown) {
      body = data;
      res.writableEnded = true;
      return res;
    },
    end(data?: unknown) {
      if (data !== undefined) body = data;
      res.writableEnded = true;
      return res;
    },
  };
  return {
    res: res as unknown as VercelResponse,
    getResult: () => ({ statusCode, body, headers }),
  };
}

test("webhook GET returns health & catalog stats without requiring BOT_TOKEN", async () => {
  const prevToken = process.env.BOT_TOKEN;
  delete process.env.BOT_TOKEN;
  try {
    const req = { method: "GET", headers: {} } as unknown as VercelRequest;
    const mock = createMockResponse();
    await handler(req, mock.res);
    const result = mock.getResult();
    assert.equal(result.statusCode, 200);
    const payload = result.body as {
      ok: boolean;
      configured: { botToken: boolean };
      catalog: { categories: number; uniqueDriveIds: number };
    };
    assert.equal(payload.ok, true);
    assert.equal(payload.configured.botToken, false);
    assert.equal(payload.catalog.categories, 15);
    assert.equal(payload.catalog.uniqueDriveIds, 5998);
  } finally {
    if (prevToken !== undefined) process.env.BOT_TOKEN = prevToken;
  }
});

test("webhook rejects non-GET/POST methods with 405 and missing BOT_TOKEN POST with 500", async () => {
  const prevToken = process.env.BOT_TOKEN;
  delete process.env.BOT_TOKEN;
  try {
    const putReq = { method: "PUT", headers: {} } as unknown as VercelRequest;
    const putMock = createMockResponse();
    await handler(putReq, putMock.res);
    assert.equal(putMock.getResult().statusCode, 405);

    const postReq = {
      method: "POST",
      headers: {},
      body: {},
    } as unknown as VercelRequest;
    const postMock = createMockResponse();
    await handler(postReq, postMock.res);
    assert.equal(postMock.getResult().statusCode, 500);
  } finally {
    if (prevToken !== undefined) process.env.BOT_TOKEN = prevToken;
  }
});
