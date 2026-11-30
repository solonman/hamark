/**
 * 案例库卡片的大小偏好：大图（上线以来的两列）或小图（一行四张左右）。
 *
 * 同深浅主题一样只存在浏览器 cookie 里（不进数据库）：首页服务端读它，首屏就按
 * 选好的大小渲染，不会先出两列大图再缩小。四个库共用这一个偏好——切的是「看列表的
 * 方式」，不是某个库的筛选条件，换页签不该跟着变。
 */

export const LIBRARY_DENSITY_COOKIE = "hm-library-density";

export const LIBRARY_DENSITIES = ["comfortable", "compact"] as const;

export type LibraryDensity = (typeof LIBRARY_DENSITIES)[number];

/** 没选过的人看到的样子：维持上线以来的两列大图。 */
export const DEFAULT_LIBRARY_DENSITY: LibraryDensity = "comfortable";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export function parseLibraryDensity(value: string | null | undefined): LibraryDensity {
  return LIBRARY_DENSITIES.includes(value as LibraryDensity)
    ? (value as LibraryDensity)
    : DEFAULT_LIBRARY_DENSITY;
}

export function libraryDensityCookie(density: LibraryDensity, options: { secure: boolean }): string {
  return [
    `${LIBRARY_DENSITY_COOKIE}=${density}`,
    "Path=/",
    `Max-Age=${ONE_YEAR_SECONDS}`,
    "SameSite=Lax",
    ...(options.secure ? ["Secure"] : []),
  ].join("; ");
}
