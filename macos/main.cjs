const { app, BrowserWindow, dialog, Menu, protocol, session } = require("electron");
const { join, resolve } = require("node:path");
const { realpath, readFile, writeFile } = require("node:fs/promises");
const { origin, serve, checkMirror } = require("./files.cjs");

protocol.registerSchemesAsPrivileged([{
  scheme: "kart",
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}]);

async function locateMirror() {
  const saved = join(app.getPath("userData"), "mirror-path.txt");
  const expected = require("./package.json").revision;
  const candidates = [
    resolve(process.resourcesPath, "../../../../mirror"),
    await readFile(saved, "utf8").catch(() => ""),
  ];
  for (;;) {
    const automatic = candidates.length > 0;
    const folder = automatic ? candidates.shift() : (await dialog.showOpenDialog({
      title: "KartSim 單機版", message: "請選擇 KartSim 專案內已下載完整的 mirror 資料夾。",
      properties: ["openDirectory"],
    })).filePaths[0];
    if (!folder && automatic) continue;
    if (!folder) return;
    try {
      const root = await realpath(folder);
      if (await checkMirror(root) !== expected) throw Error("遊戲資源版本不同，請使用建置時的 mirror 資料夾。");
      if (!automatic) await writeFile(saved, root);
      return root;
    } catch (error) {
      if (!automatic) dialog.showErrorBox("無法載入遊戲資源", error.message);
    }
  }
}

async function start() {
  const mirror = await locateMirror();
  if (!mirror) return app.quit();
  const local = session.defaultSession;
  local.setPermissionRequestHandler((_contents, _permission, reply) => reply(false));
  local.setPermissionCheckHandler(() => false);
  local.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*", "file://*/*"] },
    (_request, reply) => reply({ cancel: true }));
  local.protocol.handle("kart", serve({ mirror, web: await realpath(join(__dirname, "web")) }));
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "KartSim", submenu: [{ role: "about" }, { type: "separator" }, { role: "hide" }, { role: "quit" }] },
    { role: "editMenu" },
    { label: "視窗", submenu: [{ role: "minimize" }, { role: "togglefullscreen" }, { role: "close" }] },
  ]));
  const win = new BrowserWindow({
    width: 1280, height: 720, useContentSize: true, minWidth: 800, minHeight: 480,
    backgroundColor: "#07101d", title: "KartSim 單機版",
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", event => event.preventDefault());
  win.webContents.on("will-attach-webview", event => event.preventDefault());
  await win.loadURL(origin + "/index.html");
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => BrowserWindow.getAllWindows()[0]?.focus());
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(start).catch(error => {
    dialog.showErrorBox("KartSim 無法啟動", error.message);
    app.quit();
  });
}
