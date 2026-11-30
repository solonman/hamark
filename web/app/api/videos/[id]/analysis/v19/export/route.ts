import { getDbClient } from "@/db";
import { v04Route } from "@/lib/v04-api";
import { V04ServiceError } from "@/lib/v04-errors";
import {
  attachmentContentDisposition,
  buildV19ShotExportSheet,
  v19ShotExportFileName,
} from "@/lib/v19-shot-export";
import { formatV19VersionLabel, loadV19OwnVersionForExport } from "@/lib/v19-version-chain";
import { buildXlsx, XLSX_CONTENT_TYPE } from "@/lib/xlsx-writer";

/**
 * 导出我的拉片（docs/29）：把调用者**自己版本**的第二模块分镜表导成 .xlsx。
 * 刻意不接受 `?version=`——只能导出自己的，没有自己的版本就 404。
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const response = await v04Route(request, { mutation: false }, async (actor) => {
    const { id } = await context.params;
    const own = await loadV19OwnVersionForExport(getDbClient(), id, actor);
    if (!own) {
      throw new V04ServiceError("VERSION_NOT_FOUND", "你在这个案例还没有自己的版本，编辑任一处后即可导出。");
    }
    const exportedAt = new Date();
    const versionLabel = formatV19VersionLabel({
      number: own.number,
      baseNumber: own.baseNumber,
      ownerName: own.ownerName,
      ownerIsUploader: false,
      baseIsFinal: own.baseIsFinal,
    });
    const sheet = buildV19ShotExportSheet({
      caseTitle: own.caseTitle,
      versionLabel,
      ownerName: own.ownerName,
      payload: own.payload,
      exportedAt,
    });
    const body = buildXlsx(sheet);
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": XLSX_CONTENT_TYPE,
        "Content-Disposition": attachmentContentDisposition(v19ShotExportFileName({
          caseTitle: own.caseTitle,
          versionNumber: own.number,
          ownerName: own.ownerName,
          exportedAt,
        })),
        "Content-Length": String(body.length),
      },
    });
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
