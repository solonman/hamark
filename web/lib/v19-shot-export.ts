import type { V04ChoiceValue, V04DraftPayloadV1, V04ShotFieldKey } from "@/lib/v04-contract";
import { V04_UI_BRIDGE_OPTIONS } from "@/lib/v04-ui-fixture";
import { V04_UI_SHOT_FIELDS } from "@/lib/v04-ui-model";
import type { XlsxCell, XlsxMerge, XlsxSheet } from "@/lib/xlsx-writer";

/**
 * 导出「我的拉片」——第二模块（脚本反写）的分镜表（docs/29）。
 * 一行一个镜头；桥段三列（桥段、桥段创意作用、关键创意描述）按桥段纵向合并。
 * 纯函数，不碰数据库，便于单测。
 */

const BRIDGE_ROLE_LABELS: Record<string, string> = Object.fromEntries(
  V04_UI_BRIDGE_OPTIONS.map((item) => [item.optionId, item.labelZhCn]),
);

const SHOT_COLUMN_WIDTHS: Record<V04ShotFieldKey, number> = {
  startTime: 10,
  endTime: 10,
  shotScale: 10,
  cameraAngle: 12,
  cameraMovement: 12,
  visualContent: 40,
  screenCopy: 24,
  subtitleEffect: 14,
  dialogue: 24,
  voiceOver: 24,
  soundEffect: 16,
  music: 16,
};

const BRIDGE_COLUMNS = [
  { label: "桥段", width: 18 },
  { label: "桥段创意作用", width: 18 },
  { label: "本桥段关键创意描述", width: 32 },
] as const;

export const V19_SHOT_EXPORT_HEADERS: readonly string[] = [
  ...BRIDGE_COLUMNS.map((column) => column.label),
  "镜号",
  ...V04_UI_SHOT_FIELDS.map((field) => field.label),
];

/** 表头上方的标题行与说明行，表头在第 3 行（0 基下标 2）。 */
const HEADER_ROW_INDEX = 2;

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function choiceText(value: V04ChoiceValue | undefined): string {
  if (!value) return "";
  const fixed = (value.selectedOptionIds ?? []).map((id) => BRIDGE_ROLE_LABELS[id] ?? id);
  return [fixed.join("、"), value.customText?.trim() ?? "", value.advancedText?.trim() ?? ""]
    .filter(Boolean)
    .join(" ｜ ");
}

function bridgeRoleText(primary: V04ChoiceValue | undefined, auxiliary: V04ChoiceValue | undefined): string {
  const lines: string[] = [];
  const main = choiceText(primary);
  const aux = choiceText(auxiliary);
  if (main) lines.push(`主：${main}`);
  if (aux) lines.push(`辅：${aux}`);
  return lines.join("\n");
}

/** 导出时间写北京时间，服务器时区是 UTC。 */
export function formatBeijingDateTime(date: Date): string {
  const shifted = new Date(date.getTime() + 8 * 3600_000);
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())} `
    + `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
}

function formatBeijingCompact(date: Date): string {
  const shifted = new Date(date.getTime() + 8 * 3600_000);
  return `${shifted.getUTCFullYear()}${pad2(shifted.getUTCMonth() + 1)}${pad2(shifted.getUTCDate())}`;
}

export type V19ShotExportInput = {
  caseTitle: string;
  versionLabel: string;
  ownerName: string;
  payload: V04DraftPayloadV1;
  exportedAt: Date;
};

export function buildV19ShotExportSheet(input: V19ShotExportInput): XlsxSheet {
  const columnCount = V19_SHOT_EXPORT_HEADERS.length;
  const lastCol = columnCount - 1;
  const title = `${input.caseTitle.trim() || "未命名案例"}｜分镜表`;
  const meta = `${input.versionLabel}　导出人：${input.ownerName}　导出时间：${formatBeijingDateTime(input.exportedAt)}`;
  const rows: XlsxCell[][] = [
    [{ value: title, style: "title" }],
    [{ value: meta, style: "meta" }],
    V19_SHOT_EXPORT_HEADERS.map((label) => ({ value: label, style: "header" as const })),
  ];
  const merges: XlsxMerge[] = [
    { fromRow: 0, fromCol: 0, toRow: 0, toCol: lastCol },
    { fromRow: 1, fromCol: 0, toRow: 1, toCol: lastCol },
  ];

  let shotNumber = 0;
  const groups = input.payload.script?.shotGroups ?? [];
  groups.forEach((group, groupIndex) => {
    const bridgeLabel = [`桥段${pad2(groupIndex + 1)}`, group.bridgeName?.trim()].filter(Boolean).join("\n");
    const bridgeCells: XlsxCell[] = [
      { value: bridgeLabel, style: "body" },
      { value: bridgeRoleText(group.primaryCreativeRole, group.auxiliaryCreativeRole), style: "body" },
      { value: group.keyCreativeDescription ?? "", style: "body" },
    ];
    const firstRow = rows.length;
    const shots = group.shots ?? [];
    if (shots.length === 0) {
      // 桥段还没有镜头也照样占一行，别让写好的桥段在表里消失。
      rows.push([...bridgeCells, ...Array.from({ length: columnCount - bridgeCells.length }, () => ({ value: "", style: "body" as const }))]);
      return;
    }
    shots.forEach((shot, shotIndex) => {
      shotNumber += 1;
      const lead: XlsxCell[] = shotIndex === 0
        ? bridgeCells
        // 被合并区域里的格子仍写出空白带边框，合并后边框才完整。
        : bridgeCells.map(() => ({ value: "", style: "body" as const }));
      rows.push([
        ...lead,
        { value: pad2(shotNumber), style: "bodyCenter" },
        ...V04_UI_SHOT_FIELDS.map(({ key }) => ({
          value: String(shot[key] ?? ""),
          style: (key === "startTime" || key === "endTime" || key === "shotScale" ? "bodyCenter" : "body") as "body" | "bodyCenter",
        })),
      ]);
    });
    const lastRow = rows.length - 1;
    if (lastRow > firstRow) {
      for (let col = 0; col < BRIDGE_COLUMNS.length; col += 1) {
        merges.push({ fromRow: firstRow, fromCol: col, toRow: lastRow, toCol: col });
      }
    }
  });

  return {
    name: "分镜表",
    columnWidths: [
      ...BRIDGE_COLUMNS.map((column) => column.width),
      6,
      ...V04_UI_SHOT_FIELDS.map(({ key }) => SHOT_COLUMN_WIDTHS[key]),
    ],
    rows,
    merges,
    freezeRows: HEADER_ROW_INDEX + 1,
  };
}

/** 文件名去掉系统不允许的字符；例：「某某广告_分镜表_v3_晏恩华_20261130.xlsx」。 */
export function v19ShotExportFileName(input: { caseTitle: string; versionNumber: number; ownerName: string; exportedAt: Date }): string {
  const safe = (value: string) => value.replace(/[\\/:*?"<>|\u0000-\u001F]/g, " ").replace(/\s+/g, " ").trim();
  const title = safe(input.caseTitle).slice(0, 60) || "未命名案例";
  const owner = safe(input.ownerName) || "我";
  return `${title}_分镜表_v${input.versionNumber}_${owner}_${formatBeijingCompact(input.exportedAt)}.xlsx`;
}

/** Content-Disposition：ASCII 兜底名 + RFC 5987 的 UTF-8 文件名。 */
export function attachmentContentDisposition(fileName: string): string {
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="shot-list.xlsx"; filename*=UTF-8''${encoded}`;
}
