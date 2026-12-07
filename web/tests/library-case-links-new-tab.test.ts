// 读源码断言：四个库的列表卡片（以及复盘库月页的案例行）进入案例页时都在新标签打开，
// 列表页留在原标签，筛选、滚动位置和收藏状态不丢。上传／新建后的自动跳转不在此列，仍走本标签。

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const NEW_TAB = 'target="_blank" rel="noopener noreferrer"';

/** 取出所有指向给定 href 片段的 <Link …> 开标签。 */
function linksTo(source: string, hrefFragment: string): string[] {
  return [...source.matchAll(/<Link\b[^>]*>/g)].map((m) => m[0]).filter((tag) => tag.includes(hrefFragment));
}

const CASES: Array<{ file: string; href: string; count: number }> = [
  { file: "components/v04/V04LibraryClient.tsx", href: "href={detail}", count: 2 },
  { file: "components/v04/V04LibraryClient.tsx", href: "href={`${workspace}?taxonomy=V0.3-PILOT`}", count: 1 },
  { file: "components/report/library/ReportCard.tsx", href: "href={`/reports/", count: 2 },
  { file: "components/visual/VisualCard.tsx", href: "href={visualDetailHref(item.id)}", count: 2 },
  { file: "components/retro/RetroCard.tsx", href: "href={href}", count: 3 },
  { file: "components/retro/RetroMonthClient.tsx", href: "href={`/retro/${encodeURIComponent(row.id)}`}", count: 1 },
];

for (const { file, href, count } of CASES) {
  test(`${file}: 进入案例页的链接 ${href} 在新标签打开`, async () => {
    const tags = linksTo(await read(file), href);
    assert.equal(tags.length, count, `${file} 里 ${href} 的链接数变了`);
    for (const tag of tags) assert.ok(tag.includes(NEW_TAB), `${file} 缺少新标签属性：${tag}`);
  });
}
