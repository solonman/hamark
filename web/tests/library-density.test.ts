import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  DEFAULT_LIBRARY_DENSITY,
  LIBRARY_DENSITY_COOKIE,
  libraryDensityCookie,
  parseLibraryDensity,
} from "../lib/library-density";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("没选过或 cookie 被改坏时，维持上线以来的两列大图", () => {
  assert.equal(DEFAULT_LIBRARY_DENSITY, "comfortable");
  assert.equal(parseLibraryDensity(undefined), "comfortable");
  assert.equal(parseLibraryDensity(""), "comfortable");
  assert.equal(parseLibraryDensity("tiny"), "comfortable");
  assert.equal(parseLibraryDensity("compact"), "compact");
});

test("偏好 cookie 全站可读、存一年，https 下带 Secure", () => {
  const cookie = libraryDensityCookie("compact", { secure: true });
  assert.match(cookie, new RegExp(`^${LIBRARY_DENSITY_COOKIE}=compact; `));
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /Max-Age=31536000/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Secure/);
  assert.doesNotMatch(libraryDensityCookie("comfortable", { secure: false }), /Secure/);
});

test("四个库的工具栏都摆了同一个「小图显示」开关，首页服务端把 cookie 传进去", async () => {
  const [client, page, report, visual, retro] = await Promise.all([
    read("components/v04/V04LibraryClient.tsx"),
    read("app/page.tsx"),
    read("components/report/library/ReportLibrary.tsx"),
    read("components/visual/VisualLibrary.tsx"),
    read("components/retro/RetroLibrary.tsx"),
  ]);
  assert.match(client, /data-library-density=\{density\}/);
  assert.equal(client.match(/densityToggle=\{densityToggle\}/g)?.length, 3);
  assert.match(page, /initialDensity=\{parseLibraryDensity\(/);
  for (const source of [report, visual, retro]) assert.match(source, /\{densityToggle\}/);
});

test("小图只改网格和字号，大图那套规则一条不动", async () => {
  const css = await read("components/v04/V04Surface.module.css");
  assert.match(css, /^\.caseGrid \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/m);
  assert.match(css, /\.surface\[data-library-density="compact"\] \.caseGrid \{ grid-template-columns: repeat\(auto-fill, minmax\(260px, 1fr\)\)/);
});
