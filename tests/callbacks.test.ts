import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_CALLBACK_BYTES,
  cbCatalogItem,
  cbCategory,
  cbDriveFile,
  cbDriveFolder,
  cbDrivePage,
  cbMenu,
  cbSearchPage,
  cbSection,
  cbSpecialty,
  parseCallbackData,
} from "../src/callbacks.js";
import { getCatalog } from "../src/catalog.js";
import type { InlineKeyboard } from "grammy";
import {
  renderCategoryView,
  renderMainMenu,
  renderSectionView,
  renderSpecialtyView,
} from "../src/ui.js";

test("callback builders enforce 64-byte Telegram limit even for 73-char legacy Drive IDs", () => {
  const longId =
    "11Hm-CPX4aRHTYtHo0XKdD9wlWSqUqDrrB5GK1dQ7vbCeM0dO4ZT33VkrdJdaT41uDeSJYx-B";
  assert.equal(longId.length, 73);

  const folderCb = cbDriveFolder(longId, 2, 5);
  assert.equal(folderCb, "di:2:5");
  assert.ok(Buffer.byteLength(folderCb, "utf8") <= MAX_CALLBACK_BYTES);

  const fileCb = cbDriveFile(longId, 1, 7);
  assert.equal(fileCb, "fi:1:7");
  assert.ok(Buffer.byteLength(fileCb, "utf8") <= MAX_CALLBACK_BYTES);

  const standardId = "1sLTjui2ofILdsW0zxEmZp9wXmTZ4OjcC";
  assert.equal(cbDriveFolder(standardId, 0, 0), `d:${standardId}`);
  assert.equal(cbDriveFile(standardId, 0, 0), `f:${standardId}`);
});

test("parseCallbackData round-trips all supported callback types", () => {
  assert.deepEqual(parseCallbackData(cbMenu(1)), { type: "menu", page: 1 });
  assert.deepEqual(parseCallbackData(cbCategory(3, 2)), {
    type: "category",
    catIdx: 3,
    page: 2,
  });
  assert.deepEqual(parseCallbackData(cbSpecialty(10, 1)), {
    type: "specialty",
    specIdx: 10,
    page: 1,
  });
  assert.deepEqual(parseCallbackData(cbSection(57, 4)), {
    type: "section",
    secIdx: 57,
    page: 4,
  });
  assert.deepEqual(parseCallbackData(cbCatalogItem(7259)), {
    type: "catalogItem",
    itemIdx: 7259,
  });
  assert.deepEqual(parseCallbackData(cbDrivePage(3)), {
    type: "drivePage",
    page: 3,
  });
  assert.deepEqual(parseCallbackData(cbSearchPage(2)), {
    type: "searchPage",
    page: 2,
  });
  assert.deepEqual(parseCallbackData("bk"), { type: "back" });
  assert.deepEqual(parseCallbackData("hm"), { type: "home" });
  assert.deepEqual(parseCallbackData("noop"), { type: "noop" });
  assert.deepEqual(parseCallbackData("invalid:payload"), {
    type: "unknown",
    raw: "invalid:payload",
  });
});

test("all rendered catalog menus stay strictly within 64-byte callback_data limit", () => {
  const catalog = getCatalog();

  const checkKeyboard = (kb: InlineKeyboard) => {
    for (const row of kb.inline_keyboard) {
      for (const btn of row) {
        if ("callback_data" in btn && typeof btn.callback_data === "string") {
          const bytes = Buffer.byteLength(btn.callback_data, "utf8");
          assert.ok(
            bytes <= MAX_CALLBACK_BYTES,
            `Button callback_data exceeded 64 bytes: ${btn.callback_data}`
          );
        }
      }
    }
  };

  checkKeyboard(renderMainMenu(0).keyboard);
  checkKeyboard(renderMainMenu(1).keyboard);

  for (const cat of catalog.categories) {
    const view = renderCategoryView(cat.idx, 0);
    assert.ok(view);
    checkKeyboard(view.keyboard);
  }

  for (const sp of catalog.specialties) {
    const view = renderSpecialtyView(sp.idx, 0);
    assert.ok(view);
    checkKeyboard(view.keyboard);
  }

  for (const sec of catalog.sections) {
    const view = renderSectionView(sec.idx, 0);
    assert.ok(view);
    checkKeyboard(view.keyboard);
  }
});
