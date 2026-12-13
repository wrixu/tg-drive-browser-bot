import fs from "node:fs";
import path from "node:path";

const INPUT_PATH = process.argv[2] || "C:\\Users\\Admin\\links.json";
const OUTPUT_PATH =
  process.argv[3] ||
  path.resolve(process.cwd(), "data", "catalog.json");

/**
 * Top-level academic categories mirroring message_id 555 of Study_UnivDz58.
 */
const CATEGORY_DEFS = [
  {
    id: "law",
    title: "⚖️ حقوق وعلوم سياسية · Law",
    subtitle: "حقوق وعلوم سياسية | Droit & Sciences Politiques",
    anchorIds: [478, 481],
  },
  {
    id: "lang",
    title: "📚 آداب ولغات وترجمة · Languages",
    subtitle: "آداب ولغات وترجمة | Lettres, Langues & Traduction",
    anchorIds: [484, 487, 490, 494, 497, 500],
  },
  {
    id: "secg",
    title: "📊 علوم إقتصادية والتسيير · SECG",
    subtitle: "علوم إقتصادية وتجارية والتسيير | Economie, Commerce, Gestion",
    anchorIds: [503, 507, 510, 513, 516],
  },
  {
    id: "si",
    title: "🕌 علوم إسلامية · SI",
    subtitle: "علوم إسلامية وشريعة | Sciences Islamiques",
    anchorIds: [519],
  },
  {
    id: "sh",
    title: "🏛️ علوم إنسانية · SH",
    subtitle: "علوم إنسانية | Sciences Humaines",
    anchorIds: [522, 525, 528, 531, 534],
  },
  {
    id: "ss",
    title: "🧠 علوم إجتماعية · SS",
    subtitle: "علوم إجتماعية | Sciences Sociales",
    anchorIds: [537, 540, 543, 546, 549],
  },
  {
    id: "staps",
    title: "🏅 نشاطات بدنية ورياضية · STAPS",
    subtitle: "التربية البدنية والرياضية | STAPS",
    anchorIds: [552],
  },
  {
    id: "ens",
    title: "🎓 المدارس العليا للأساتذة · ENS",
    subtitle: "المدارس العليا للأساتذة | ENS & ENSSM",
    anchorIds: [250, 257],
  },
  {
    id: "archi",
    title: "📐 هندسة معمارية وعمران · Archi",
    subtitle: "الهندسة المعمارية وتقنيات المدينة | Architecture & GTU",
    anchorIds: [259, 262],
  },
  {
    id: "mi",
    title: "💻 إعلام آلي ورياضيات · MI",
    subtitle: "الإعلام الآلي والرياضيات | Mathématiques & Informatique",
    anchorIds: [265, 286],
  },
  {
    id: "med",
    title: "🩺 علوم طبية · Medical",
    subtitle: "طب، طب الأسنان، صيدلة، شبه طبي | Sciences Médicales",
    anchorIds: [294, 319, 324, 334],
  },
  {
    id: "sm",
    title: "⚛️ علوم المادة · SM",
    subtitle: "كيمياء وفيزياء | Sciences de la Matière",
    anchorIds: [338, 341, 345],
  },
  {
    id: "snv",
    title: "🧬 علوم الطبيعة والحياة · SNV",
    subtitle: "بيولوجيا، فلاحة، بيطرة | Sciences de la Nature et de la Vie",
    anchorIds: [351, 355, 363, 366, 369, 372, 375, 378],
  },
  {
    id: "stu",
    title: "🌍 علوم الأرض والكون · STU",
    subtitle: "جيولوجيا، جغرافيا، جيوفيزياء | Sciences de la Terre",
    anchorIds: [381, 384, 387],
  },
  {
    id: "st",
    title: "⚙️ علوم وتكنولوجيا وهندسة · ST",
    subtitle: "علوم وتكنولوجيا وجميع فروع الهندسة | Sciences & Technologies",
    anchorIds: [
      390, 397, 407, 410, 414, 417, 422, 425, 428, 433, 438, 441, 444, 447,
      450, 453, 455, 458, 462, 465, 468, 472, 475,
    ],
  },
];

/**
 * Extract Google Drive resource ID and kind from any valid drive.google.com URL.
 */
function parseDriveUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  let url;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (
    url.hostname !== "drive.google.com" &&
    !url.hostname.endsWith(".drive.google.com")
  ) {
    return null;
  }

  const folderMatch = url.pathname.match(/\/folders\/([A-Za-z0-9_-]+)/);
  if (folderMatch) {
    const id = folderMatch[1];
    return {
      kind: "folder",
      driveId: id,
      url: `https://drive.google.com/drive/folders/${id}`,
    };
  }

  const fileMatch = url.pathname.match(/\/file\/d\/([A-Za-z0-9_-]+)/);
  if (fileMatch) {
    const id = fileMatch[1];
    return {
      kind: "file",
      driveId: id,
      url: `https://drive.google.com/file/d/${id}/view`,
    };
  }

  const idParam = url.searchParams.get("id");
  if (idParam && /^[A-Za-z0-9_-]+$/.test(idParam)) {
    return {
      kind: "folder",
      driveId: idParam,
      url: `https://drive.google.com/drive/folders/${idParam}`,
    };
  }

  return null;
}

/**
 * Extract header lines that appear before the first markdown link in text_preview.
 */
function extractHeaderLines(textPreview) {
  if (!textPreview) return [];
  const lines = textPreview
    .split("\n")
    .map((line) => line.replace(/\*+/g, "").replace(/—+/g, "").trim())
    .filter(Boolean);

  const headers = [];
  for (const line of lines) {
    const bracketIdx = line.indexOf("[");
    if (bracketIdx === -1) {
      headers.push(line);
    } else {
      const before = line.slice(0, bracketIdx).trim();
      if (before) headers.push(before);
      break;
    }
  }
  return headers;
}

function cleanLine(text) {
  return text.replace(/\s+/g, " ").trim();
}

function stripAcronymOnly(lines, specialtyHeader) {
  if (lines.length <= 1) return lines;
  const codeMatch = specialtyHeader.match(/\(([^)]+)\)/);
  const code = codeMatch ? codeMatch[1].trim().toLowerCase() : null;
  const baseName = specialtyHeader
    .replace(/\([^)]*\)/g, "")
    .trim()
    .toLowerCase();

  return lines.filter((line, idx) => {
    const lower = line.toLowerCase();
    if (idx === 0 && lower === specialtyHeader.toLowerCase()) return false;
    if (code && lower === code) return false;
    if (baseName && lower === baseName) return false;
    return true;
  });
}

function normalizeSectionTitle(lines, specialtyHeader, fallbackTitle, firstMsgId) {
  let cleaned = stripAcronymOnly(lines, specialtyHeader).map(cleanLine);
  // Fix known 100-char preview truncation on message 381 ("Lic" -> "Licence")
  cleaned = cleaned.map((l) => (l === "Lic" ? "Licence" : l));

  // Clarify channel typo on message 511 ("Medecine" posted inside Sciences Economiques)
  if (firstMsgId === 511 && cleaned[0] === "Medecine") {
    cleaned[0] = "اقتصاد (تسمية المصدر: Medecine)";
  }

  if (cleaned.length === 0) return fallbackTitle;
  return cleaned.join(" — ");
}

function isContinuationMessage(textPreview) {
  const firstNonEmpty = (textPreview || "")
    .split("\n")
    .map((l) => l.replace(/\*+/g, "").trim())
    .find(Boolean);
  return Boolean(firstNonEmpty && /^\[?\d+\]/.test(firstNonEmpty));
}

/**
 * Computes LMD academic progression sort key:
 * L1 -> L2 -> L3 -> M1 -> M2 -> Année01..06 -> Ingénieur01..05 -> Ecole01..05 -> Doctorat -> Résidanat -> Concours -> Mémoires -> Mix
 * General sections (without "—") precede specialized sub-tracks within the same level.
 */
function getLmdSortRank(title, anchorId) {
  const isSpecialized = title.includes("—") ? 1 : 0;

  // Keep Pharmacy main 6-year Année01+ program ahead of LMD sub-tracks
  if (anchorId === 324 && /\bAnnée01\b/i.test(title)) {
    return [5, 0];
  }

  if (/\b(?:Licence01|L01|L1)\b/i.test(title)) return [10, isSpecialized];
  if (/\b(?:Licence02|L02|L2)\b/i.test(title)) return [20, isSpecialized];
  if (/\b(?:Licence03|L03|L3|Licence)\b/i.test(title)) return [30, isSpecialized];
  if (/\b(?:Master01|M01|M1)\b/i.test(title)) return [40, isSpecialized];
  if (/\b(?:Master02|M02|M2)\b/i.test(title)) return [50, isSpecialized];

  const anneeMatch = title.match(/\bAnnée0?(\d+)\b/i);
  if (anneeMatch) return [60 + Number.parseInt(anneeMatch[1], 10), isSpecialized];

  const ingMatch = title.match(/\bIngénieur0?(\d+)\b/i);
  if (ingMatch) return [70 + Number.parseInt(ingMatch[1], 10), isSpecialized];

  const ecoleMatch = title.match(/\bEcole0?(\d+)\b/i);
  if (ecoleMatch) return [80 + Number.parseInt(ecoleMatch[1], 10), isSpecialized];

  if (/\bDoctorat\b/i.test(title)) return [90, isSpecialized];
  if (/\bRésidanat\b/i.test(title)) return [95, isSpecialized];
  if (/\bConcours\b/i.test(title)) return [100, isSpecialized];
  if (/\bMémoires\b/i.test(title)) return [110, isSpecialized];
  if (/\bMix\b/i.test(title)) return [120, isSpecialized];

  return [85, isSpecialized];
}

function buildCatalog() {
  const raw = JSON.parse(fs.readFileSync(INPUT_PATH, "utf8"));

  const indexMsg =
    raw.find((m) => m.message_id === 555) ||
    raw.find((m) => m.message_id === 6);
  if (!indexMsg) {
    throw new Error("Could not find index message 555 or 6 in links.json");
  }

  const anchors = indexMsg.links
    .map((l) => {
      const msgId = Number.parseInt((l.url || "").split("/").pop() || "", 10);
      return {
        indexLabel: cleanLine(l.label || ""),
        anchorId: msgId,
      };
    })
    .filter((a) => Number.isFinite(a.anchorId))
    .sort((a, b) => a.anchorId - b.anchorId);

  const anchorMap = new Map(anchors.map((a) => [a.anchorId, a]));

  const assignedAnchors = new Set();
  for (const cat of CATEGORY_DEFS) {
    for (const aid of cat.anchorIds) {
      if (!anchorMap.has(aid)) {
        throw new Error(`Category ${cat.id} references unknown anchor ${aid}`);
      }
      if (assignedAnchors.has(aid)) {
        throw new Error(`Anchor ${aid} assigned to multiple categories`);
      }
      assignedAnchors.add(aid);
    }
  }
  for (const a of anchors) {
    if (!assignedAnchors.has(a.anchorId)) {
      throw new Error(`Unassigned anchor ${a.anchorId} (${a.indexLabel})`);
    }
  }

  const driveMsgs = raw
    .map((m) => {
      const parsedLinks = [];
      for (const l of m.links || []) {
        const parsed = parseDriveUrl(l.url);
        if (parsed) {
          parsedLinks.push({
            rawLabel: cleanLine(l.label || ""),
            ...parsed,
          });
        }
      }
      return {
        messageId: m.message_id,
        textPreview: m.text_preview || "",
        links: parsedLinks,
      };
    })
    .filter((m) => m.links.length > 0)
    .sort((a, b) => a.messageId - b.messageId);

  const msgsByAnchor = new Map(anchors.map((a) => [a.anchorId, []]));
  for (const m of driveMsgs) {
    let owner = null;
    for (const a of anchors) {
      if (a.anchorId <= m.messageId) owner = a;
      else break;
    }
    if (!owner) {
      throw new Error(`Orphaned Drive message ${m.messageId}`);
    }
    msgsByAnchor.get(owner.anchorId).push(m);
  }

  const categories = [];
  const specialties = [];
  const sections = [];
  const items = [];
  const uniqueDriveIds = new Set();
  let totalRawLinks = 0;

  for (const catDef of CATEGORY_DEFS) {
    const catIdx = categories.length;
    const specialtyIndices = [];

    for (const anchorId of catDef.anchorIds) {
      const anchor = anchorMap.get(anchorId);
      const msgs = msgsByAnchor.get(anchorId) || [];
      if (msgs.length === 0) continue;

      const firstHeaders = extractHeaderLines(msgs[0].textPreview);
      const rawAnchorHeader = firstHeaders[0] || anchor.indexLabel;

      let specialtyTitle = anchor.indexLabel;
      if (
        anchor.indexLabel === "جذع مشترك" ||
        anchor.indexLabel === "جميع التخصصات"
      ) {
        specialtyTitle = `${rawAnchorHeader} — ${anchor.indexLabel}`;
      } else if (
        msgs[0].messageId === anchorId &&
        rawAnchorHeader &&
        rawAnchorHeader.toLowerCase() !== anchor.indexLabel.toLowerCase()
      ) {
        if (rawAnchorHeader.includes(anchor.indexLabel)) {
          specialtyTitle = rawAnchorHeader;
        } else {
          specialtyTitle = `${anchor.indexLabel} — ${rawAnchorHeader}`;
        }
      }

      const specIdx = specialties.length;
      specialtyIndices.push(specIdx);

      // Group continuation messages into the preceding section
      const groupedMsgs = [];
      for (const m of msgs) {
        if (groupedMsgs.length > 0 && isContinuationMessage(m.textPreview)) {
          groupedMsgs[groupedMsgs.length - 1].messages.push(m);
        } else {
          groupedMsgs.push({
            firstMessage: m,
            messages: [m],
          });
        }
      }

      // Prepare sections before sorting by LMD progression
      const preparedSections = groupedMsgs.map((grp, origOrder) => {
        const headers = extractHeaderLines(grp.firstMessage.textPreview);
        const baseTitle = normalizeSectionTitle(
          headers,
          rawAnchorHeader,
          specialtyTitle,
          grp.firstMessage.messageId
        );

        const allLinks = grp.messages.flatMap((m) =>
          m.links.map((l) => ({ ...l, messageId: m.messageId }))
        );
        totalRawLinks += allLinks.length;

        let part = 1;
        let hasResets = false;
        let prevNum = null;
        const tempEntries = [];
        const seenInSection = new Set();

        for (const link of allLinks) {
          const num = Number.parseInt(link.rawLabel, 10);
          // Only treat genuine restarts at [01] as a new subsection group
          // (checked before deduplication so a reused [01] folder still starts the new group)
          if (Number.isFinite(num) && prevNum !== null && num === 1 && prevNum >= 1) {
            hasResets = true;
            part += 1;
          }
          if (Number.isFinite(num)) {
            prevNum = num;
          }

          if (seenInSection.has(link.driveId)) {
            continue;
          }
          seenInSection.add(link.driveId);

          tempEntries.push({
            ...link,
            part,
          });
        }

        const sectionTitle =
          hasResets && /^(?:Licence01|Licence02|Année01|LMD — Licence01)$/i.test(baseTitle)
            ? `${baseTitle}+ (${part} مجموعات)`
            : baseTitle;

        const [tier, subTier] = getLmdSortRank(baseTitle, anchorId);
        return {
          origOrder,
          tier,
          subTier,
          sectionTitle,
          messageIds: grp.messages.map((m) => m.messageId),
          hasResets,
          tempEntries,
        };
      });

      // Sort sections strictly in LMD academic progression order
      preparedSections.sort(
        (a, b) =>
          a.tier - b.tier ||
          a.subTier - b.subTier ||
          a.origOrder - b.origOrder
      );

      const sectionIndices = [];
      for (const prep of preparedSections) {
        const secIdx = sections.length;
        sectionIndices.push(secIdx);
        const itemIndices = [];

        for (const entry of prep.tempEntries) {
          const itemIdx = items.length;
          itemIndices.push(itemIdx);
          uniqueDriveIds.add(entry.driveId);

          const label = prep.hasResets
            ? `G${entry.part} · #${entry.rawLabel || String(itemIndices.length)}`
            : `Drive #${entry.rawLabel || String(itemIndices.length)}`;

          items.push({
            idx: itemIdx,
            secIdx,
            specIdx,
            catIdx,
            label,
            kind: entry.kind,
            driveId: entry.driveId,
            url: entry.url,
            messageId: entry.messageId,
          });
        }

        sections.push({
          idx: secIdx,
          specIdx,
          catIdx,
          title: prep.sectionTitle,
          messageIds: prep.messageIds,
          itemIndices,
        });
      }

      specialties.push({
        idx: specIdx,
        catIdx,
        anchorId,
        title: specialtyTitle,
        indexLabel: anchor.indexLabel,
        sectionIndices,
      });
    }

    categories.push({
      idx: catIdx,
      id: catDef.id,
      title: catDef.title,
      subtitle: catDef.subtitle,
      specialtyIndices,
    });
  }

  const catalog = {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: "Study_UnivDz58 (links.json)",
    stats: {
      categories: categories.length,
      specialties: specialties.length,
      sections: sections.length,
      items: items.length,
      uniqueDriveIds: uniqueDriveIds.size,
      rawDriveLinks: totalRawLinks,
    },
    categories,
    specialties,
    sections,
    items,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(catalog, null, 2), "utf8");
  console.log("Generated catalog:", catalog.stats);
}

buildCatalog();
