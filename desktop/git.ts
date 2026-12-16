import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import { resolve } from "node:path";
export const clean = (s: string) =>
  s
    .replace(/(https?:\/\/)[^\s/]+@/gi, "$1***@")
    .replace(/(https?:\/\/[^\s?]+)\?\S+/gi, "$1")
    .slice(0, 1400);
export async function git(cwd: string, ...args: string[]) {
  try {
    return (
      await promisify(execFile)(
        "git",
        ["--literal-pathspecs", "-c", "core.quotepath=false", ...args],
        {
          cwd,
          windowsHide: true,
          maxBuffer: 12 * 1024 * 1024,
          timeout: 90000,
          env: {
            ...process.env,
            GIT_TERMINAL_PROMPT: "0",
            GCM_INTERACTIVE: "never",
            GIT_PAGER: "cat",
          },
        },
      )
    ).stdout.replace(/\r?\n$/, "");
  } catch (e: any) {
    if (args.includes("--no-index") && e.code === 1) return String(e.stdout);
    throw Error(
      clean(
        e.stderr ||
          (e.code === "ENOENT"
            ? "找不到 Git 或仓库目录"
            : "Git 执行失败、超时或输出超过 12 MB"),
      ),
    );
  }
}
function check(ok: unknown, msg = "仓库状态已变化，请刷新后重试") {
  if (!ok) throw Error(msg);
}
export class Repo {
  logs: string[] = [];
  ids = new Set<string>();
  fetched = "";
  constructor(public cwd: string) {}
  g = (...args: string[]) => git(this.cwd, ...args);
  async state() {
    const g = this.g;
    const [raw, head, branch, refs, remote, index] = await Promise.all([
      g("status", "--porcelain=v1", "--no-renames", "-zuall"),
      g("rev-parse", "--verify", "HEAD").catch(() => ""),
      g("symbolic-ref", "--short", "HEAD").catch(() => ""),
      g("for-each-ref", "--format=%(refname:short)", "refs/heads"),
      g("remote"),
      g("ls-files", "--stage", "-z"),
    ]);
    const files = raw
      .split("\0")
      .filter(Boolean)
      .flatMap((row) => {
        const path = row.slice(3),
          xy = row.slice(0, 2);
        if (xy === "??") return [{ path, status: "?", cached: false }];
        if (["DD", "AU", "UD", "UA", "DU", "AA", "UU"].includes(xy))
          return [{ path, status: "冲突", cached: false }];
        return [1, 0]
          .filter((i) => xy[i] !== " ")
          .map((i) => ({ path, status: xy[i], cached: i === 0 }));
      });
    const token = createHash("sha256")
      .update(JSON.stringify([branch, head, index]))
      .digest("hex");
    const upstream = await g("rev-parse", "--abbrev-ref", "@{u}").catch(
      () => "",
    );
    const [ahead, behind] = upstream
      ? (await g("rev-list", "--left-right", "--count", "HEAD...@{u}"))
          .split(/\s+/)
          .map(Number)
      : [null, null];
    return {
      cwd: this.cwd,
      files,
      token,
      branch,
      head,
      upstream,
      ahead,
      behind,
      branches: refs.split("\n").filter(Boolean),
      origin: remote.split("\n").includes("origin"),
      fetched: this.fetched,
    };
  }
  async history() {
    const g = this.g,
      fmt = "--format=%H%x09%P%x09%D%x09%an%x09%as%x09%s";
    const head = await g("rev-parse", "--verify", "HEAD").catch(() => "");
    let log = await g(
      "log",
      "--topo-order",
      "--decorate=short",
      fmt,
      "-300",
      "--all",
    );
    if (head && !log.split("\n").some((l) => l.startsWith(head)))
      log = (await g("log", "--decorate=short", fmt, "-1", head)) + "\n" + log;
    const rows = log
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        const [sha, p, refs, author, date, ...t] = l.split("\t");
        return {
          sha,
          parents: p.split(" ").filter(Boolean),
          refs,
          author,
          date,
          title: t.join(" "),
        };
      });
    this.ids = new Set(rows.map((x) => x.sha));
    return rows;
  }
  async run(op: string, a = "", b = ""): Promise<string> {
    const g = this.g;
    const call = (...args: string[]) => {
      this.logs.unshift(
        new Date().toLocaleTimeString() +
          "  git " +
          args
            .map((x, i) =>
              args[i - 1] === "-m"
                ? "「提交信息」"
                : /\s/.test(x)
                  ? JSON.stringify(x)
                  : x,
            )
            .join(" "),
      );
      this.logs.length = Math.min(this.logs.length, 150);
      return g(...args);
    };
    const opts = [
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      "--no-renames",
    ];
    if (op === "fetch") {
      await call("fetch", "origin");
      this.fetched = new Date().toLocaleString();
      return "已获取远程更新，未合并";
    }
    if (["show", "tree", "branch"].includes(op)) {
      check(this.ids.has(a) || (await this.history()).some((x) => x.sha === a));
      if (op === "show")
        return call("show", ...opts, "--format=fuller", "--stat", "-p", a);
      check(
        /^[\p{L}\p{N}_][\p{L}\p{N}_.\/-]{0,90}$/u.test(b) &&
          b.toUpperCase() !== "HEAD",
        "分支名无效",
      );
      await g("check-ref-format", "--branch", b);
      if (op === "branch") return call("branch", b, a);
      const dir = resolve(this.cwd + "-" + b.replaceAll("/", "-"));
      check(
        !(await lstat(dir).catch((e) => {
          if (e.code !== "ENOENT") throw e;
        })),
        "目标目录已存在",
      );
      await call("worktree", "add", "-b", b, dir, a);
      return dir;
    }
    const s = await this.state();
    if (op === "stageAll") {
      check(
        !s.files.some((f) => f.status === "冲突"),
        "存在未解决的冲突，无法全部暂存",
      );
      return call("add", "-A");
    }
    if (["diff", "cached", "stage", "unstage"].includes(op)) {
      const cached = op === "cached" || op === "unstage",
        f = s.files.find((x) => x.path === a && x.cached === cached);
      check(f);
      if (op === "stage") return call("add", "--", a);
      if (op === "unstage")
        return s.head
          ? call("restore", "--staged", "--", a)
          : call("rm", "--cached", "--", a);
      if (f?.status === "?")
        return call("diff", ...opts, "--no-index", "--", "/dev/null", a);
      return call("diff", ...opts, ...(cached ? ["--cached"] : []), "--", a);
    }
    if (op === "preview") {
      check(s.token === a);
      return call("diff", "--cached", ...opts);
    }
    if (op === "commit") {
      check(
        s.token === b &&
          s.files.some((x) => x.cached) &&
          a.trim() &&
          !s.files.some((x) => x.status === "冲突"),
      );
      return call("commit", "-m", a.trim());
    }
    if (op === "switch") {
      check(s.files.length === 0, "请先提交或自行储藏修改");
      check(s.branches.includes(a));
      return call("switch", "--no-overwrite-ignore", "--", a);
    }
    if (op === "push" || op === "pull") {
      check(s.origin && s.branch && s.branch === a && s.head === b && b);
      if (op === "push")
        return call("push", "-u", "origin", `refs/heads/${a}:refs/heads/${a}`);
      check(
        !s.files.length && s.upstream === "origin/" + a,
        "仅支持干净工作区且跟踪 origin 同名分支的快进拉取",
      );
      return call("pull", "--ff-only", "--no-rebase", "origin", a);
    }
    throw Error("不支持此操作");
  }
}
export type State = Awaited<ReturnType<Repo["state"]>>;
export type Row = Awaited<ReturnType<Repo["history"]>>[number];
