import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { join, resolve } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { git, Repo, clean } from "./git";
app.whenReady().then(() => {
  const file = join(app.getPath("userData"), "recent.json");
  let recent: string[] = [];
  try {
    recent = JSON.parse(readFileSync(file, "utf8")).filter(
      (s: any) => typeof s === "string",
    );
  } catch {}
  const win = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 720,
    minHeight: 570,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.setMenu(null);
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  let repo: Repo | undefined,
    queue = Promise.resolve<any>(null);
  async function execute(cwd: string, op: string, a = "", b = "") {
    if (op === "recent") return recent;
    if (["open", "init", "recentOpen"].includes(op)) {
      let dir = a;
      if (op === "recentOpen") {
        if (!recent.includes(dir)) throw Error("目录不在最近列表");
      } else {
        let result = await dialog.showOpenDialog(win, {
          title:
            op === "init" ? "选择要初始化的可信目录" : "打开可信的 Git 仓库",
          properties: ["openDirectory", "createDirectory"],
        });
        if (result.canceled) return null;
        dir = result.filePaths[0];
      }
      if (op === "init") {
        if (await git(dir, "rev-parse", "--git-dir").catch(() => ""))
          throw Error("目录已位于仓库中，请直接打开");
        if (
          (
            await dialog.showMessageBox(win, {
              message: `在 ${dir} 初始化 Git 仓库？`,
              buttons: ["取消", "初始化"],
              cancelId: 0,
            })
          ).response !== 1
        )
          return null;
        await git(dir, "init", "-b", "main");
      }
      const path = resolve(await git(dir, "rev-parse", "--show-toplevel"));
      const next = new Repo(path),
        state = await next.state();
      remember(path);
      repo = next;
      return state;
    }
    if (!repo || cwd !== repo.cwd) throw Error("请重新选择仓库");
    if (op === "folder") return shell.openPath(cwd);
    if (op === "logs") return repo.logs;
    if (op === "state") return repo.state();
    if (op === "history") return repo.history();
    const value = await repo.run(op, a, b);
    if (op === "tree") remember(value);
    return value;
  }
  function remember(p: string) {
    recent = [p, ...recent.filter((x) => x !== p)].slice(0, 16);
    writeFileSync(file, JSON.stringify(recent));
  }
  ipcMain.handle("gv", (e, ...args: string[]) => {
    if (
      e.senderFrame !== win.webContents.mainFrame ||
      !args.every((x) => typeof x === "string")
    )
      throw Error("请求无效");
    return (queue = queue
      .then(() => execute(args[0], args[1], args[2], args[3]))
      .then(
        (data) => ({ data }),
        (err) => ({ error: clean(err.message) }),
      ));
  });
  win.loadFile(join(__dirname, "../dist/index.html"));
});
app.on("window-all-closed", () => app.quit());
