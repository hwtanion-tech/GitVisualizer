const { _electron } = require("playwright-core"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  { execFileSync } = require("node:child_process");
(async () => {
  const temp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "gv-ui-")),
    dir = path.join(temp, "项目");
  fs.mkdirSync(dir);
  const git = (...args) =>
    execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  git("init", "-b", "main");
  git("config", "user.name", "Tester");
  git("config", "user.email", "test@example.invalid");
  fs.writeFileSync(path.join(dir, "你好.txt"), "hello git");
  const exe = process.argv[2];
  const app = await _electron.launch({
    executablePath: exe || require("electron"),
    args: ["--user-data-dir=" + path.join(temp, "data"), ...(exe ? [] : ["."])],
  });
  try {
    await app.evaluate(({ dialog }, d) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [d] });
    }, dir);
    let p = await app.firstWindow(),
      err = [];
    p.setDefaultTimeout(9000);
    p.on("pageerror", (e) => err.push(e.message));
    let click = (t) => p.getByText(t, { exact: true }).first().click();
    await click("打开仓库");
    await p
      .getByText(/hello git/)
      .first()
      .waitFor();
    await p.getByTitle("暂存", { exact: true }).click();
    await p.getByTitle("取消暂存", { exact: true }).click();
    await click("全部暂存");
    await p.getByTitle("取消暂存", { exact: true }).waitFor();
    assert(await p.getByRole("button", { name: "全部暂存", exact: true }).isDisabled());
    await p.fill("textarea", "初次提交");
    await click("预览提交");
    await click("确认提交");
    await p.getByText("工作区干净", { exact: true }).waitFor();
    assert.equal(git("log", "-1", "--format=%s"), "初次提交");
    await click("分支");
    await p.getByText("HEAD", { exact: true }).first().waitFor();
    await click("设置");
    await click("海蓝");
    await click("布局");
    await click("工作区");
    await p.locator("[role=separator]").press("ArrowRight");
    await click("历史");
    await click("初次提交");
    await p
      .getByText(/hello git/)
      .first()
      .waitFor();
    assert.deepEqual(err, []);
    console.log("Desktop PASS", exe || "dev");
  } finally {
    await app.close();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 4 });
  }
})();
