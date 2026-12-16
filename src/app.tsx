import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutPanelLeft,
  GitBranch,
  GitFork,
  History,
  Terminal,
  Settings2,
  FolderOpen,
  ChevronDown,
  RefreshCw,
  ArrowDown,
  ArrowUp,
  CloudDownload,
  Plus,
  Minus,
  GitCommitHorizontal,
  X,
  FolderGit2,
} from "lucide-react";
import type { State, Row } from "../desktop/git";
import { Graph, Diff, Settings, type Pref } from "./Views";
import "./style.css";
declare global {
  interface Window {
    gv: {
      invoke: (...args: string[]) => Promise<{ data: any; error?: string }>;
    };
  }
}
const pages = ["工作区", "历史", "分支", "命令", "设置"],
  icons = [LayoutPanelLeft, History, GitFork, Terminal, Settings2];
const base = (x: string) => x.split(/[\\/]/).pop();
type FileItem = State["files"][number];
function App() {
  const [s, state] = useState<State>(),
    [recent, list] = useState<string[]>([]),
    [rows, history] = useState<Row[]>([]),
    [logs, log] = useState<string[]>([]),
    [page, setPage] = useState(0),
    [file, choose] = useState<FileItem>(),
    [diff, view] = useState(""),
    [drafts, save] = useState<Record<string, string>>({}),
    [busy, lock] = useState(false),
    [notice, tell] = useState(""),
    [modal, show] = useState(""),
    [detail, setDetail] = useState(""),
    [node, pick] = useState<Row>(),
    [name, type] = useState(""),
    [query, search] = useState(""),
    [pref, settings] = useState<Pref>(() => ({
      width: 31,
      stack: 54,
      color: "#208467",
      full: false,
      auto: false,
      font: 14,
      ...JSON.parse(localStorage.prefs || "{}"),
    }));
  const guard = useRef(false),
    box = useRef<HTMLDialogElement>(null);
  const cwd = s?.cwd || "",
    draft = drafts[cwd] || "",
    staged = s?.files.filter((f) => f.cached) || [],
    draftTo = (value: string) => save((prev) => ({ ...prev, [cwd]: value }));
  const change = (p: Partial<Pref>) => {
    const v = { ...pref, ...p };
    settings(v);
    localStorage.prefs = JSON.stringify(v);
  };
  async function call(op: string, a = "", b = "", path = cwd) {
    let res = await window.gv.invoke(path, op, a, b);
    if (res.error) throw Error(res.error);
    return res.data;
  }
  async function job(fn: () => Promise<void>) {
    if (guard.current) return;
    guard.current = true;
    lock(true);
    tell("");
    try {
      await fn();
    } catch (e: any) {
      tell(e.message);
    } finally {
      guard.current = false;
      lock(false);
    }
  }
  async function reload(next?: State) {
    const v: State = next || (await call("state"));
    state(v);
    const path = v.cwd;
    const f =
      v.files.find(
        (i) =>
          path === cwd && i.cached === file?.cached && i.path === file.path,
      ) || v.files[0];
    choose(f);
    list(await call("recent"));
    history(await call("history", "", "", path));
    log(await call("logs", "", "", path));
  }
  function open(op = "open", dir = "") {
    job(async () => {
      const result = await call(op, dir);
      if (!result) return;
      show("");
      setPage(0);
      history([]);
      view("");
      log([]);
      search("");
      await reload(result);
    });
  }
  useEffect(() => {
    call("recent")
      .then(list)
      .catch((e) => tell(e.message));
  }, []);
  useEffect(() => {
    let current = true;
    view("");
    if (file)
      call(file.cached ? "cached" : "diff", file.path)
        .then((out) => {
          if (current) view(out || "无文本差异（可能是空文件或文件模式变化）");
        })
        .catch((e) => {
          if (current) view(e.message);
        });
    return () => {
      current = false;
    };
  }, [file, cwd]);
  useEffect(() => {
    if (modal) box.current?.showModal();
    else box.current?.close();
  }, [modal]);
  function go(i: number) {
    setPage(i);
    if (i === 2 && s?.origin && pref.auto) run("fetch");
    else if (i === 3 && s) call("logs").then(log);
  }
  function run(op: string, a = "", b = "") {
    job(async () => {
      show("");
      let output = "";
      try {
        output = await call(op, a, b);
        if (op === "commit") draftTo("");
      } catch (e) {
        await reload();
        throw e;
      }
      await reload();
      if (op === "tree") {
        setDetail(output);
        show("已创建独立工作目录");
      } else
        tell(
          (
            {
              stage: "已暂存",
              stageAll: "已执行全部暂存，请核对暂存区",
              unstage: "已取消暂存",
              fetch: "已更新远程跟踪分支，未合并",
              commit: "已提交到本地，未推送",
              push: "已推送",
              pull: "快进拉取完成",
              branch: "已创建分支",
              switch: "已切换分支",
            } as Record<string, string>
          )[op] || "操作完成",
        );
    });
  }
  function preview(x?: Row) {
    job(async () => {
      type("");
      pick(x);
      setDetail(
        x ? await call("show", x.sha) : await call("preview", s!.token),
      );
      show(x ? "提交详情" : "核对本次提交");
    });
  }
  function resize(
    el: HTMLElement,
    event: React.PointerEvent | React.KeyboardEvent,
  ) {
    const r = el.parentElement!.getBoundingClientRect(),
      wide = window.innerWidth > 850,
      key = wide ? "width" : "stack";
    let value =
      "clientX" in event
        ? 100 *
          (wide
            ? (event.clientX - r.x) / r.width
            : (event.clientY - r.y) / r.height)
        : pref[key] + (/Right|Down/.test(event.key) ? 2 : -2);
    change({ [key]: Math.max(20, Math.min(78, Math.round(value))) });
  }
  const repoList = (
    <>
      <div className="line">
        <button className="primary" onClick={() => open()}>
          <FolderOpen />
          打开仓库
        </button>
        <button className="sel" onClick={() => open("init")}>
          <Plus />
          初始化仓库
        </button>
      </div>
      <h3>最近打开</h3>
      {recent.map((path) => (
        <button
          key={path}
          className={"recent " + (path === cwd ? "sel" : "")}
          onClick={() => open("recentOpen", path)}
        >
          <FolderGit2 />
          <span>
            {base(path)}
            <small>{path}</small>
          </span>
        </button>
      ))}
      <p className="muted">
        仅打开可信仓库。Git 操作会沿用本地配置及仓库钩子。
      </p>
    </>
  );
  const group = (cached: boolean) => {
    const items = s!.files.filter((f) => f.cached === cached);
    return (
      <>
        <h3 className="line">
          <span className="grow">
            {cached ? "已暂存" : "未暂存"}　{items.length}
          </span>
          {!cached && (
            <button
              className="sel"
              style={{ padding: "4px 8px" }}
              disabled={
                busy || !items.length || items.some((f) => f.status === "冲突")
              }
              title={
                items.some((f) => f.status === "冲突")
                  ? "请先解决冲突"
                  : "git add -A · 包含新增、修改、删除及部分暂存文件的最新内容"
              }
              onClick={() => run("stageAll")}
            >
              全部暂存
            </button>
          )}
        </h3>
        {items.map((f) => (
          <div
            className={"line item " + (f === file ? "sel" : "")}
            key={f.path}
          >
            <button title={f.path} className="grow" onClick={() => choose(f)}>
              <b className={"s" + f.status}>{f.status}</b>
              <span className="cut">{base(f.path)}</span>
              <small className="cut">
                {f.path.slice(0, f.path.lastIndexOf("/") + 1)}
              </small>
            </button>
            <button
              title={cached ? "取消暂存" : "暂存"}
              onClick={() =>
                f.status === "冲突"
                  ? tell("请先在外部解决冲突并标记为已解决")
                  : run(cached ? "unstage" : "stage", f.path)
              }
            >
              {cached ? <Minus /> : <Plus />}
            </button>
          </div>
        ))}
      </>
    );
  };
  return (
    <div
      className="app"
      style={
        {
          "--a": pref.color,
          "--width": pref.width + "%",
          "--stack": pref.stack + "%",
          "--font": pref.font + "px",
        } as React.CSSProperties
      }
    >
      <nav>
        <GitFork size={33} />
        {pages.map((t, i) => {
          const I = icons[i];
          return (
            <button
              key={t}
              disabled={busy}
              onClick={() => go(i)}
              className={page === i ? "active" : ""}
            >
              <I size={22} />
              {t}
            </button>
          );
        })}
      </nav>
      <header>
        <button
          className="cut"
          disabled={busy}
          title={cwd}
          onClick={() => show("切换仓库")}
        >
          <FolderOpen />
          {base(cwd) || "GitVisualizer"}
          <ChevronDown />
        </button>
        {s && (
          <>
            <button disabled={busy} onClick={() => show("切换分支")}>
              <GitBranch />
              <span className="cut">{s.branch || "分离 HEAD"}</span>
            </button>
            <small className="wide">
              {s.upstream ? `↑ ${s.ahead}　↓ ${s.behind}` : "未跟踪"}
            </small>
            <div className="grow" />
            <button
              title="刷新本地状态"
              disabled={busy}
              onClick={() => job(() => reload())}
            >
              <RefreshCw />
            </button>
            {s.origin && (
              <>
                <button disabled={busy} onClick={() => run("fetch")}>
                  <CloudDownload />
                  获取
                </button>
                <button
                  disabled={busy || !s.head}
                  onClick={() => show("快进拉取")}
                >
                  <ArrowDown />
                  拉取
                </button>
                <button
                  disabled={busy || !s.branch || !s.head}
                  onClick={() => show("推送分支")}
                >
                  <ArrowUp />
                  推送
                </button>
              </>
            )}
          </>
        )}
      </header>
      <main inert={busy}>
        {page === 4 ? (
          <Settings pref={pref} change={change} />
        ) : !s ? (
          <article className="welcome">
            <h2>选择工作仓库</h2>
            {repoList}
          </article>
        ) : page === 0 ? (
          <div className="work">
            <section>
              <div className="bar">
                <h2>文件变更</h2>
                <small>{new Set(s.files.map((f) => f.path)).size}</small>
              </div>
              <div className="files">
                {group(false)}
                {group(true)}
              </div>
              <div className="form">
                <strong>提交信息</strong>
                <textarea
                  placeholder="简要描述本次修改…"
                  value={draft}
                  onChange={(e) => draftTo(e.target.value)}
                />
                <small>
                  仅提交已暂存的 {staged.length} 项至 {s.branch || "分离 HEAD"}
                </small>
                <button
                  className="primary"
                  disabled={
                    !draft.trim() ||
                    !staged.length ||
                    !s.branch ||
                    s.files.some((f) => f.status === "冲突")
                  }
                  onClick={() => preview()}
                >
                  <GitCommitHorizontal />
                  预览提交
                </button>
              </div>
            </section>
            <div
              role="separator"
              className="grip"
              tabIndex={0}
              title="拖动调整 · 双击还原"
              onDoubleClick={() => change({ width: 31, stack: 54 })}
              onPointerDown={(e) =>
                e.currentTarget.setPointerCapture(e.pointerId)
              }
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                  resize(e.currentTarget, e);
              }}
              onKeyDown={(e) => {
                if (e.key.startsWith("Arrow")) resize(e.currentTarget, e);
              }}
            />
            <section>
              {file ? (
                <>
                  <div className="bar">
                    <strong className="cut" title={file.path}>
                      {file.path}
                    </strong>
                    <small>
                      {file.cached
                        ? "HEAD → 暂存区"
                        : file.status === "?"
                          ? "未跟踪文件"
                          : "暂存区 → 工作区"}
                    </small>
                  </div>
                  <Diff text={diff} />
                </>
              ) : (
                <article>
                  <h2>工作区干净</h2>
                  <p>没有待提交的文件。</p>
                  <button className="sel" onClick={() => call("folder")}>
                    在资源管理器中打开
                  </button>
                </article>
              )}
            </section>
          </div>
        ) : page === 3 ? (
          <article>
            <h2>操作记录</h2>
            <p>当前仓库会话 · 不记录提交正文</p>
            {logs.map((x, i) => (
              <pre key={i}>{x}</pre>
            ))}
          </article>
        ) : (
          <article>
            <div className="line">
              <h2>{page === 2 ? "分支关系" : "提交历史"}</h2>
              {page === 2 ? (
                <>
                  <button
                    className="sel"
                    onClick={() =>
                      document
                        .getElementById("head")
                        ?.scrollIntoView({ block: "center" })
                    }
                  >
                    定位 HEAD
                  </button>
                  <button onClick={() => show("切换分支")}>切换分支</button>
                </>
              ) : (
                <input
                  value={query}
                  placeholder="搜索作者、标题或编号"
                  onChange={(e) => search(e.target.value)}
                />
              )}
            </div>
            <p className="muted">
              {s.upstream
                ? `${s.upstream}　领先 ${s.ahead} · 落后 ${s.behind}`
                : "无跟踪分支"}
              　{s.fetched ? "获取于 " + s.fetched : "本地快照"}　·　最近 300
              个节点
            </p>
            {!rows.length && <p>暂无提交</p>}
            {page === 2 ? (
              <Graph
                rows={rows}
                head={s.head}
                full={pref.full}
                pick={preview}
              />
            ) : (
              rows
                .filter((r) =>
                  [r.author, r.sha, r.title]
                    .join(" ")
                    .toLowerCase()
                    .includes(query.toLowerCase()),
                )
                .map((x) => (
                  <button
                    key={x.sha}
                    className="recent"
                    onClick={() => preview(x)}
                  >
                    <History />
                    <span className="cut">
                      <span>{x.title}</span>
                      <small>
                        {x.author} · {x.date}　
                        {pref.full ? x.sha : x.sha.slice(0, 8)}
                      </small>
                    </span>
                  </button>
                ))
            )}
          </article>
        )}
      </main>
      <footer>
        <Terminal />
        <span className="cut">
          {busy
            ? "正在执行 Git 操作…"
            : logs[0] || cwd || "GitVisualizer 0.1.0"}
        </span>
      </footer>
      <dialog ref={box} onCancel={() => show("")}>
        <div className="line">
          <h2 className="grow">{modal}</h2>
          <button onClick={() => show("")}>
            <X />
          </button>
        </div>
        {modal === "切换仓库" ? (
          repoList
        ) : modal === "已创建独立工作目录" ? (
          <>
            <pre>{detail}</pre>
            <button
              className="primary"
              onClick={() => open("recentOpen", detail)}
            >
              打开新工作目录
            </button>
          </>
        ) : (
          s && (
            <>
              {modal === "切换分支" ? (
                s.branches.map((x) => (
                  <button
                    className="recent"
                    key={x}
                    disabled={x === s.branch}
                    onClick={() => run("switch", x)}
                  >
                    <GitBranch />
                    {x}
                    {x === s.branch ? " · 当前" : ""}
                  </button>
                ))
              ) : modal === "核对本次提交" ? (
                <>
                  <p>
                    {cwd} · {s.branch}　仅提交以下暂存项，不推送
                  </p>
                  <pre>{draft}</pre>
                  {staged.map((x) => (
                    <small key={x.path}>
                      {x.status}　{x.path}
                    </small>
                  ))}
                  <Diff text={detail} />
                  <button
                    className="primary"
                    onClick={() => run("commit", draft, s.token)}
                  >
                    确认提交
                  </button>
                </>
              ) : modal === "提交详情" && node ? (
                <>
                  <Diff text={detail} />
                  <p>从 {node.sha.slice(0, 8)} 开始工作 · 不改变当前目录</p>
                  <input
                    placeholder="新分支名，如 feat/sidebar"
                    value={name}
                    onChange={(e) => type(e.target.value)}
                  />
                  <button
                    disabled={!name}
                    onClick={() => run("branch", node.sha, name)}
                  >
                    仅创建分支
                  </button>
                  <button
                    disabled={!name}
                    className="primary"
                    onClick={() => run("tree", node.sha, name)}
                  >
                    创建分支和独立目录
                  </button>
                  <small>
                    {cwd}-{name.replaceAll("/", "-")}
                  </small>
                </>
              ) : modal === "快进拉取" ? (
                <>
                  <p>
                    将 origin/{s.branch} 快进到本地 {s.branch}
                    ，更新工作文件。分叉或工作区不干净时停止。
                  </p>
                  <button
                    className="primary"
                    onClick={() => run("pull", s.branch, s.head)}
                  >
                    确认拉取
                  </button>
                </>
              ) : modal === "推送分支" ? (
                <>
                  <p>
                    {cwd} · {s.head.slice(0, 8)}
                  </p>
                  <p>
                    推送 {s.branch} 到 origin/{s.branch}{" "}
                    并设为跟踪分支。不强制覆盖远程历史。
                  </p>
                  <button
                    className="primary"
                    onClick={() => run("push", s.branch, s.head)}
                  >
                    确认推送
                  </button>
                </>
              ) : null}
            </>
          )
        )}
        {notice && <pre>{notice}</pre>}
      </dialog>
      {notice && !modal && (
        <button className="notice" onClick={() => tell("")}>
          {notice}
          <X />
        </button>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
