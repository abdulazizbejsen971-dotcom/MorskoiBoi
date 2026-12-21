const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const path = require('path');
const server = require('./server.js');
let win;
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    const port = await server.start(path.join(__dirname, '..', 'game'));
    if (!port) {
      dialog.showErrorBox('Морской бой', 'Порты 8080-8089 заняты. Закрой другие программы и запусти игру снова.');
      return app.quit();
    }
    win = new BrowserWindow({
      width: 1280,
      height: 720,
      minWidth: 800,
      minHeight: 450,
      show: false,
      fullscreen: !process.env.SEA_WINDOW,
      backgroundColor: '#040e14',
      title: 'Морской бой',
      icon: path.join(__dirname, 'icon.png'),
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    const home = `http://localhost:${port}/`,
      w = win.webContents;
    win.once('ready-to-show', () => win.show());
    w.session.setPermissionRequestHandler((_, __, done) => done(false));
    // ссылки на авторов звука открываются в обычном браузере
    const out = (u) => /^https:\/\/(freesound|creativecommons)\.org\//.test(u) && shell.openExternal(u);
    w.setWindowOpenHandler(({ url }) => {
      out(url);
      return { action: 'deny' };
    });
    w.on('will-navigate', (e, url) => {
      if (url.startsWith(home)) return;
      e.preventDefault();
      out(url);
    });
    w.on('before-input-event', (e, k) => {
      if (k.type !== 'keyDown') return;
      if (k.key === 'F11' || (k.key === 'Enter' && k.alt)) {
        win.setFullScreen(!win.isFullScreen());
        e.preventDefault();
      }
    });
    win.loadURL(home + '?app=pc');
  });
  app.on('window-all-closed', () => app.quit());
}
