const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { execFileSync } = require("node:child_process");
const { Repo } = require("../out/git.js");
test("切换分支遇到同名忽略文件时保留文件内容和当前分支", async (t) => {
  const cwd = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "gv-switch-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const file = path.join(cwd, "ignored");
  git("init", "-b", "main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.invalid");
  fs.writeFileSync(path.join(cwd, ".gitignore"), "ignored\n");
  git("add", ".gitignore");
  git("commit", "-m", "base");
  git("switch", "-c", "topic");
  fs.writeFileSync(file, "tracked");
  git("add", "-f", "ignored");
  git("commit", "-m", "track ignored file");
  git("switch", "main");
  fs.writeFileSync(file, "local");
  a.equal(git("status", "--porcelain"), "");
  await a.rejects(new Repo(cwd).run("switch", "topic"));
  a.equal(fs.readFileSync(file, "utf8"), "local");
  a.equal(git("branch", "--show-current"), "main");
});
test("全部暂存新增、修改和删除，不包含忽略项，不自动解决冲突", async (t) => {
  const cwd = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "gv-all-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const g = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const write = (name, value) => fs.writeFileSync(path.join(cwd, name), value);
  const repo = new Repo(cwd);
  g("init", "-b", "main");
  g("config", "user.name", "Test");
  g("config", "user.email", "test@example.invalid");
  write(".gitignore", "ignored\n");
  write("one", "old");
  write("gone", "remove");
  g("add", "-A");
  g("commit", "-m", "base");
  write("one", "partial");
  g("add", "one");
  write("one", "new");
  write("ignored", "skip");
  write("two", "added");
  fs.unlinkSync(path.join(cwd, "gone"));
  await repo.run("stageAll");
  a.equal(g("show", ":one"), "new");
  a.equal(g("diff", "--cached", "--name-only"), "gone\none\ntwo");
  a.equal(g("diff", "--name-only"), "");
  g("commit", "-m", "changes");
  g("switch", "-c", "other", "HEAD~1");
  write("one", "other");
  g("commit", "-am", "other");
  a.throws(() => g("merge", "main"));
  await a.rejects(repo.run("stageAll"), /冲突/);
  a.ok(g("ls-files", "-u"));
});
test("中文路径、空仓库、同一文件两种差异、过期确认、工作树与远程", async (t) => {
  const root = fs.mkdtempSync(path.join(require("os").tmpdir(), "gv-")),
    d = path.join(root, "中文 项目");
  fs.mkdirSync(d);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", args, { cwd: d, encoding: "utf8" }).trim();
  git("init", "-b", "main");
  git("config", "user.name", "Local Test");
  git("config", "user.email", "test@example.invalid");
  let repo = new Repo(d),
    p = "a [2].txt",
    write = (v) => fs.writeFileSync(path.join(d, p), v);
  let op = (...args) => repo.run(...args);
  a.equal((await repo.state()).head, "");
  write("one");
  a.match(await op("diff", p), /one/);
  await op("stage", p);
  await op("unstage", p);
  await op("stage", p);
  await op("commit", "first", (await repo.state()).token);
  let first = git("rev-parse", "HEAD");
  write("two");
  await op("stage", p);
  write("three");
  let s = await repo.state();
  a.equal(s.files.length, 2);
  a.match(await op("cached", p), /two/);
  a.match(await op("diff", p), /three/);
  git("add", "--", p);
  await a.rejects(op("commit", "oops", s.token));
  await op("commit", "second", (await repo.state()).token);
  let dir = await op("tree", first, "older");
  a.equal(fs.readFileSync(path.join(dir, p), "utf8"), "one");
  a.equal(git("branch", "--show-current"), "main");
  await a.rejects(op("tree", first, "../bad"));
  git("init", "--bare", "../origin.git");
  git("remote", "add", "origin", "../origin.git");
  await op("push", "main", git("rev-parse", "HEAD"));
  await op("fetch");
  a.equal((await repo.state()).behind, 0);
  await op("pull", "main", git("rev-parse", "HEAD"));
  await op("branch", first, "topic");
  await op("switch", "topic");
  a.equal(git("rev-parse", "HEAD"), first);
  a.match(await op("show", first), /one/);
  await a.rejects(op("stage", "../bad"));
});
