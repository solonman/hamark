"use client";

import { libraryDensityCookie, type LibraryDensity } from "@/lib/library-density";
import v04 from "@/components/v04/V04Surface.module.css";

/** 写回 cookie，下次打开首页服务端直接按这个大小渲染。 */
export function persistLibraryDensity(density: LibraryDensity) {
  document.cookie = libraryDensityCookie(density, { secure: window.location.protocol === "https:" });
}

/**
 * 四个库工具栏里同一个「小图显示」开关：长相和「按周显示」一样是一颗可亮起的胶囊，
 * 亮着就是小图。只有两档，所以不做成分段按钮，和站里其它开关保持一种样子。
 */
export default function LibraryDensityToggle({
  density,
  onChange,
}: {
  density: LibraryDensity;
  onChange: (next: LibraryDensity) => void;
}) {
  const compact = density === "compact";
  return (
    <button
      type="button"
      className={`${v04.weekToggle} ${compact ? v04.weekToggleOn : ""}`.trim()}
      aria-pressed={compact}
      title={compact ? "现在是小图，再点一次回到两列大图" : "缩小卡片，一行放更多案例（四个库通用，会记住你的选择）"}
      onClick={() => onChange(compact ? "comfortable" : "compact")}
    >
      小图显示
    </button>
  );
}
