// 导出我的拉片（docs/29）：分镜表版式、.xlsx 打包、只能导出自己的版本。

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { inflateRawSync } from "node:zlib";
import type { DbClient } from "../db/index.ts";
import { emptyV04ChoiceValue, emptyV04DraftPayload } from "../lib/v04-domain.ts";
import type { V04DraftPayloadV1, V04ShotGroupPayload, V04ShotPayload } from "../lib/v04-contract.ts";
import type { V04Actor } from "../lib/v04-workspace-service.ts";
import {
  attachmentContentDisposition,
  buildV19ShotExportSheet,
  formatBeijingDateTime,
  V19_SHOT_EXPORT_HEADERS,
  v19ShotExportFileName,
} from "../lib/v19-shot-export.ts";
import { loadV19OwnVersionForExport } from "../lib/v19-version-chain.ts";
import { buildXlsx, crc32, xlsxColumnName, xlsxSheetName, type XlsxCell } from "../lib/xlsx-writer.ts";

const NOW = new Date("2026-11-30T06:05:00.000Z");

function shot(id: string, orderIndex: number, overrides: Partial<V04ShotPayload> = {}): V04ShotPayload {
  return {
    id, orderIndex,
    startTime: "", endTime: "", shotScale: "", cameraAngle: "", cameraMovement: "",
    visualContent: "", screenCopy: "", subtitleEffect: "", dialogue: "", voiceOver: "",
    soundEffect: "", music: "",
    ...overrides,
  };
}

function group(id: string, orderIndex: number, shots: V04ShotPayload[], overrides: Partial<V04ShotGroupPayload> = {}): V04ShotGroupPayload {
  return {
    id, orderIndex, bridgeName: "",
    primaryCreativeRole: emptyV04ChoiceValue(),
    auxiliaryCreativeRole: emptyV04ChoiceValue(),
    keyCreativeDescription: "",
    shots,
    ...overrides,
  };
}

function payload(): V04DraftPayloadV1 {
  return {
    ...emptyV04DraftPayload(),
    script: {
      shotGroups: [
        group("g1", 0, [
          shot("s1", 0, { startTime: "00:00", endTime: "00:02", shotScale: "近景", visualContent: "孩子躲进井盖" }),
          shot("s2", 1, { startTime: "00:03", endTime: "00:05", dialogue: "你在哪？" }),
        ], {
          bridgeName: "捉迷藏",
          primaryCreativeRole: { ...emptyV04ChoiceValue(), selectedOptionIds: ["ESTABLISH_CHARACTER_RELATIONSHIP"] },
          auxiliaryCreativeRole: { ...emptyV04ChoiceValue(), customText: "埋伏笔" },
          keyCreativeDescription: "用游戏建立亲子关系",
        }),
        group("g2", 1, []),
        group("g3", 2, [shot("s3", 0, { music: "钢琴" })], { bridgeName: "揭晓" }),
      ],
    },
  };
}

function cellText(cell: XlsxCell | undefined): string {
  if (cell == null) return "";
  return typeof cell === "string" ? cell : cell.value;
}

function sheet() {
  return buildV19ShotExportSheet({
    caseTitle: "某品牌广告",
    versionLabel: "v3（基于v1，晏恩华）",
    ownerName: "晏恩华",
    payload: payload(),
    exportedAt: NOW,
  });
}

test("分镜表：标题、说明行、表头，一行一个镜头，镜号跨桥段连续", () => {
  const result = sheet();
  assert.equal(cellText(result.rows[0][0]), "某品牌广告｜分镜表");
  assert.equal(cellText(result.rows[1][0]), "v3（基于v1，晏恩华）　导出人：晏恩华　导出时间：2026-11-30 14:05");
  assert.deepEqual(result.rows[2].map(cellText), [...V19_SHOT_EXPORT_HEADERS]);
  assert.deepEqual(V19_SHOT_EXPORT_HEADERS.slice(0, 5), ["桥段", "桥段创意作用", "本桥段关键创意描述", "镜号", "开始时间"]);
  assert.equal(V19_SHOT_EXPORT_HEADERS.length, 16);
  assert.equal(result.columnWidths.length, 16);
  assert.equal(result.freezeRows, 3);

  const body = result.rows.slice(3).map((row) => row.map(cellText));
  assert.equal(body.length, 4, "g1 两个镜头 + g2 空桥段一行 + g3 一个镜头");
  assert.deepEqual(body[0].slice(0, 7), ["桥段01\n捉迷藏", "主：建立人物／关系\n辅：埋伏笔", "用游戏建立亲子关系", "01", "00:00", "00:02", "近景"]);
  assert.equal(body[0][9], "孩子躲进井盖");
  assert.deepEqual(body[1].slice(0, 4), ["", "", "", "02"]);
  assert.equal(body[1][12], "你在哪？");
  assert.deepEqual(body[2].slice(0, 4), ["桥段02", "", "", ""], "没有镜头的桥段照样占一行");
  assert.deepEqual(body[3].slice(0, 4), ["桥段03\n揭晓", "", "", "03"]);
  assert.equal(body[3][15], "钢琴");
  for (const row of result.rows.slice(3)) assert.equal(row.length, 16);
});

test("分镜表：桥段三列按桥段纵向合并，标题与说明行横向合并", () => {
  assert.deepEqual(sheet().merges, [
    { fromRow: 0, fromCol: 0, toRow: 0, toCol: 15 },
    { fromRow: 1, fromCol: 0, toRow: 1, toCol: 15 },
    { fromRow: 3, fromCol: 0, toRow: 4, toCol: 0 },
    { fromRow: 3, fromCol: 1, toRow: 4, toCol: 1 },
    { fromRow: 3, fromCol: 2, toRow: 4, toCol: 2 },
  ]);
});

test("分镜表：还没拆桥段时只有表头", () => {
  const result = buildV19ShotExportSheet({
    caseTitle: "", versionLabel: "v1（初始版本，张三）", ownerName: "张三", payload: emptyV04DraftPayload(), exportedAt: NOW,
  });
  assert.equal(result.rows.length, 3);
  assert.equal(cellText(result.rows[0][0]), "未命名案例｜分镜表");
});

test("文件名与下载头：去掉非法字符、北京时间日期、UTF-8 文件名", () => {
  const name = v19ShotExportFileName({ caseTitle: "A/B:广告?", versionNumber: 3, ownerName: "晏恩华", exportedAt: new Date("2026-11-30T17:00:00Z") });
  assert.equal(name, "A B 广告_分镜表_v3_晏恩华_20261201.xlsx");
  const header = attachmentContentDisposition(name);
  assert.match(header, /^attachment; filename="shot-list\.xlsx"; filename\*=UTF-8''/);
  assert.equal(decodeURIComponent(header.split("UTF-8''")[1]), name);
  assert.equal(formatBeijingDateTime(new Date("2026-12-31T16:30:00Z")), "2027-01-01 00:30");
});

test("xlsx 小工具：列名、工作表名", () => {
  assert.equal(xlsxColumnName(0), "A");
  assert.equal(xlsxColumnName(25), "Z");
  assert.equal(xlsxColumnName(26), "AA");
  assert.equal(xlsxSheetName("a/b[c]"), "a b c");
  assert.equal(xlsxSheetName(""), "Sheet1");
});

/** 顺序读本地文件头（写出时没有数据描述符），解压并校验 CRC。 */
function unzip(buffer: Buffer): Map<string, string> {
  const files = new Map<string, string>();
  let offset = 0;
  while (buffer.readUInt32LE(offset) === 0x04034b50) {
    const method = buffer.readUInt16LE(offset + 8);
    const crc = buffer.readUInt32LE(offset + 14);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const size = buffer.readUInt32LE(offset + 22);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const name = buffer.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
    const start = offset + 30 + nameLength + extraLength;
    const compressed = buffer.subarray(start, start + compressedSize);
    assert.equal(method, 8);
    const raw = inflateRawSync(compressed);
    assert.equal(raw.length, size);
    assert.equal(crc32(raw), crc, `${name} CRC`);
    files.set(name, raw.toString("utf8"));
    offset = start + compressedSize;
  }
  assert.equal(buffer.readUInt32LE(offset), 0x02014b50, "本地文件之后紧跟中央目录");
  const end = buffer.length - 22;
  assert.equal(buffer.readUInt32LE(end), 0x06054b50);
  assert.equal(buffer.readUInt16LE(end + 10), files.size);
  return files;
}

test("xlsx 打包：结构完整、文字转义、控制字符剔除、合并与冻结写入", () => {
  const source = payload();
  source.script.shotGroups[0].shots[0].visualContent = "A&B <镜头>\u0007\r\n第二行";
  const buffer = buildXlsx(buildV19ShotExportSheet({
    caseTitle: "某品牌广告", versionLabel: "v3", ownerName: "晏恩华", payload: source, exportedAt: NOW,
  }));
  const files = unzip(buffer);
  assert.deepEqual([...files.keys()], [
    "[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml",
  ]);
  const xml = files.get("xl/worksheets/sheet1.xml")!;
  assert.ok(xml.includes("A&amp;B &lt;镜头&gt;\n第二行"));
  assert.ok(!xml.includes("\u0007"));
  assert.ok(xml.includes(`<mergeCell ref="A4:A5"/>`));
  assert.ok(xml.includes(`<mergeCell ref="A1:P1"/>`));
  assert.ok(xml.includes(`state="frozen"`));
  assert.ok(files.get("xl/workbook.xml")!.includes(`name="分镜表"`));
  assert.match(files.get("xl/styles.xml")!, /<cellXfs count="6">/);
});

// ---------------------------------------------------------------------------
// 只能导出自己的版本
// ---------------------------------------------------------------------------

function actor(userId: string, displayName: string): V04Actor {
  return { userId, identityKey: `${userId}@example.test`, displayName, sessionId: "session", requestId: "request" };
}

type Call = { sql: string; values: unknown[] };

function fakeDb(options: { ownVersion: boolean; trashed?: boolean; noWorkspace?: boolean }) {
  const calls: Call[] = [];
  const db = {
    prepare(sql: string) {
      let values: unknown[] = [];
      const statement = {
        bind(...next: unknown[]) { values = next; return statement; },
        async first() {
          calls.push({ sql, values });
          if (/FROM videos\s+WHERE id = \?/.test(sql) && /deletion_state/.test(sql)) {
            return { id: "video1", deleted_at: options.trashed ? "2026-11-01" : null, deletion_state: options.trashed ? "TRASHED" : "ACTIVE" };
          }
          if (/SELECT title FROM videos/.test(sql)) return { title: "某品牌广告" };
          if (/FROM collaboration_workspaces/.test(sql)) {
            return options.noWorkspace ? null : { id: "ws1", video_id: "video1", created_by_user_id: "user_liu", status: "ACTIVE" };
          }
          if (/FROM analysis_versions/.test(sql) && /owner_user_id = \?/.test(sql)) {
            if (!options.ownVersion) return null;
            return {
              id: "ver_mine", version_number: 3, owner_user_id: values[1], owner_name_snapshot: "晏恩华",
              base_version_number: 1, base_is_final: false, version_kind: "PERSONAL", payload_json: JSON.stringify(payload()),
            };
          }
          throw new Error(`unexpected first: ${sql}`);
        },
        async all() { throw new Error(`unexpected all: ${sql}`); },
        async run() { throw new Error(`unexpected run: ${sql}`); },
      };
      return statement;
    },
  };
  return { db: db as unknown as DbClient, calls };
}

test("只读调用者自己的个人版本：按本人 id 查、只查 PERSONAL，不写库", async () => {
  const { db, calls } = fakeDb({ ownVersion: true });
  const own = await loadV19OwnVersionForExport(db, "video1", actor("user_yan", "晏恩华"));
  assert.ok(own);
  assert.equal(own.number, 3);
  assert.equal(own.baseNumber, 1);
  assert.equal(own.ownerName, "晏恩华");
  assert.equal(own.caseTitle, "某品牌广告");
  assert.equal(own.payload.script.shotGroups.length, 3);
  const versionQuery = calls.find((call) => /FROM analysis_versions/.test(call.sql))!;
  assert.match(versionQuery.sql, /version_kind = 'PERSONAL'/);
  assert.deepEqual(versionQuery.values, ["ws1", "user_yan"]);
  assert.ok(calls.every((call) => /^\s*SELECT/i.test(call.sql)));
});

test("没有自己的版本（含案例还没人动过）时不给别人的版本", async () => {
  assert.equal(await loadV19OwnVersionForExport(fakeDb({ ownVersion: false }).db, "video1", actor("user_yan", "晏恩华")), null);
  assert.equal(await loadV19OwnVersionForExport(fakeDb({ ownVersion: false }).db, "video1", actor("user_liu", "刘梦娜")), null,
    "上传者也一样：没编辑过就没有真实版本");
  assert.equal(await loadV19OwnVersionForExport(fakeDb({ ownVersion: true, noWorkspace: true }).db, "video1", actor("user_yan", "晏恩华")), null);
});

test("回收站里的案例不能导出", async () => {
  await assert.rejects(
    loadV19OwnVersionForExport(fakeDb({ ownVersion: true, trashed: true }).db, "video1", actor("user_yan", "晏恩华")),
    /回收站/,
  );
});

test("导出接口不接受版本参数，页面只在看自己的版本时给按钮", async () => {
  const route = await readFile(new URL("../app/api/videos/[id]/analysis/v19/export/route.ts", import.meta.url), "utf8");
  assert.ok(route.includes("loadV19OwnVersionForExport"));
  assert.ok(!/searchParams/.test(route), "不读 ?version=，只能导出自己的");
  assert.ok(route.includes("mutation: false"));
  const client = await readFile(new URL("../components/v04/V04StudioClient.tsx", import.meta.url), "utf8");
  assert.match(client, /onExportShots=\{!isFinalVersionView && model\.myVersionId !== null && model\.current\.id === model\.myVersionId/);
});
