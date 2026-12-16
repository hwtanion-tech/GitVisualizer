import type { Row } from "../desktop/git";
import { useState } from "react";
export function Diff({ text }: { text: string }) {
  let a = 0,
    b = 0;
  return (
    <div className="diff">
      {text
        .split("\n")
        .slice(0, 6000)
        .map((l, i) => {
          let match = l.match(/^@@ -(\d+).*?\+(\d+)/);
          if (match) {
            a = +match[1];
            b = +match[2];
          }
          const meta =
            match || (!a && !b) || /^(diff --git|index |--- |\+\+\+ )/.test(l);
          if (l.startsWith("diff --git")) a = b = 0;
          const plus = !meta && l.startsWith("+"),
            minus = !meta && l.startsWith("-");
          return (
            <div
              key={i}
              className={plus ? "add" : minus ? "del" : meta ? "meta" : ""}
            >
              <i>{meta || plus ? "" : a++}</i>
              <i>{meta || minus ? "" : b++}</i> {l}
            </div>
          );
        })}
      {text.split("\n").length > 6000 && <p>仅预览前 6000 行</p>}
    </div>
  );
}
export function Graph({
  rows,
  head,
  full,
  pick,
}: {
  rows: Row[];
  head: string;
  full: boolean;
  pick: (row: Row) => void;
}) {
  let lanes: string[] = [],
    width = 1;
  const colors = ["var(--a)", "#cd7433", "#497fca", "#ad6299"];
  const pos = (n: number) => 13 + 17 * n;
  const points = rows.map((row) => {
    let i = lanes.indexOf(row.sha);
    const old = lanes.slice();
    if (i < 0) i = lanes.length;
    lanes.splice(i, 1);
    row.parents.forEach((p, j) => {
      if (!lanes.includes(p)) lanes.splice(i + j, 0, p);
    });
    width = Math.max(width, i + 1, lanes.length);
    let lines = old.map((id, k) => (
      <path key={id} d={`M${pos(k)} 0V30`} stroke={colors[k % 4]} />
    ));
    [...old.filter((id) => id !== row.sha), ...row.parents].forEach((p, j) => {
      const k =
        j < old.filter((id) => id !== row.sha).length ? old.indexOf(p) : i;
      const x = pos(k),
        y = pos(lanes.indexOf(p));
      lines.push(
        <path
          key={"to" + j}
          stroke={colors[lanes.indexOf(p) % 4]}
          d={`M${x} 30 C${x} 49 ${y} 43 ${y} 60`}
        />,
      );
    });
    return { row, i, lines };
  });
  return (
    <>
      {points.map(({ row, i, lines }) => (
        <button
          key={row.sha}
          className={"node " + (head === row.sha ? "sel" : "")}
          id={head === row.sha ? "head" : undefined}
          onClick={() => pick(row)}
        >
          <svg width={pos(width)} height="60" strokeWidth="2" fill="none">
            {lines}
            <circle
              cx={pos(i)}
              cy="30"
              r={head === row.sha ? 7 : 5}
              fill={colors[i % 4]}
            />
          </svg>
          <span className="grow cut">
            {head === row.sha && <b>HEAD</b>} <span>{row.title}</span>
            <small>
              {full ? row.sha : row.sha.slice(0, 8)}　{row.refs}
            </small>
          </span>
          <small>
            {row.author} · {row.date}
          </small>
        </button>
      ))}
    </>
  );
}
export const themes = {
  松绿: "#208467",
  海蓝: "#306bb1",
  藤紫: "#7957a6",
  陶红: "#ae5050",
  琥珀: "#975c17",
  石墨: "#42515d",
};
export type Pref = {
  color: string;
  full: boolean;
  auto: boolean;
  width: number;
  stack: number;
  font: number;
};
export function Settings({
  pref,
  change,
}: {
  pref: Pref;
  change: (p: Partial<Pref>) => void;
}) {
  const [tab, set] = useState(0),
    tabs = ["外观", "布局", "分支", "远程", "关于"];
  return (
    <div className="prefs">
      <aside>
        <h2>设置</h2>
        {tabs.map((t, i) => (
          <button
            className={i === tab ? "sel" : ""}
            key={t}
            onClick={() => set(i)}
          >
            {t}
          </button>
        ))}
      </aside>
      <article>
        <h2>{tabs[tab]}</h2>
        {
          [
            <>
              <h3>主题颜色</h3>
              {Object.entries(themes).map(([k, c]) => (
                <button
                  className={pref.color === c ? "sel" : ""}
                  onClick={() => change({ color: c })}
                  key={k}
                >
                  <span
                    style={{
                      background: c,
                      width: 22,
                      height: 22,
                      borderRadius: "50%",
                    }}
                  />
                  {k}
                </button>
              ))}
              <p>
                差异字号　
                <input
                  type="range"
                  min={12}
                  max={20}
                  value={pref.font}
                  onChange={(e) => change({ font: +e.target.value })}
                />{" "}
                {pref.font}px
              </p>
            </>,
            <>
              <p>拖动分隔线调整比例，双击恢复默认值。宽屏和窄屏分别记忆。</p>
              <button
                className="sel"
                onClick={() => change({ width: 31, stack: 54 })}
              >
                恢复默认比例
              </button>
            </>,
            <label>
              <input
                type="checkbox"
                checked={pref.full}
                onChange={() => change({ full: !pref.full })}
              />
              显示完整提交编号
            </label>,
            <label>
              <input
                type="checkbox"
                checked={pref.auto}
                onChange={() => change({ auto: !pref.auto })}
              />
              进入分支页时从 origin 获取更新，不合并
            </label>,
            <p>
              GitVisualizer 0.1.0　·　使用系统 Git 和已有凭据。仅打开可信仓库。
            </p>,
          ][tab]
        }
      </article>
    </div>
  );
}
