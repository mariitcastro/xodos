// Xodó'S para Windows: abre o Xodó'S numa janela própria e, na hora de transmitir a tela,
// manda só o som do programa escolhido (o jogo), sem as vozes da call nem do Discord.
const { app, BrowserWindow, session, desktopCapturer, ipcMain, shell, Menu, Tray, nativeImage, Notification } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { autoUpdater } = require('electron-updater');

const SITE = 'https://mariitcastro.github.io/xodos/';
const ORIGIN = 'https://mariitcastro.github.io';

// a transmissão e a call não podem desacelerar quando a janela vai para trás do jogo...
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
// ...mas a janela escondida para de ser desenhada (sobra placa de vídeo para o jogo).
// Captura de tela/janela pela placa de vídeo (Windows Graphics Capture), bem mais leve que o modo antigo.
app.commandLine.appendSwitch('enable-features', 'AllowWgcScreenCapturer,AllowWgcWindowCapturer,AllowWgcZeroHz');
app.setAppUserModelId('io.github.mariitcastro.xodos');

if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null;
let tray = null;
let quitting = false;
const startHidden = process.argv.includes('--hidden');

// preferências do app (fechar pra bandeja, abrir com o Windows)
const PREFS_FILE = () => path.join(app.getPath('userData'), 'prefs.json');
let prefs = { tray: true, trayTipShown: false };
function loadPrefs() { try { prefs = { ...prefs, ...JSON.parse(fs.readFileSync(PREFS_FILE(), 'utf8')) }; } catch {} }
function savePrefs() { try { fs.writeFileSync(PREFS_FILE(), JSON.stringify(prefs)); } catch {} }
function showWin() { if (!win) return createWindow(); if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function quitApp() { quitting = true; app.quit(); }
const startWithWindows = () => { try { return app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin; } catch { return false; } };
function trayMenu() {
  return Menu.buildFromTemplate([
    { label: "Abrir o Xodó'S", click: showWin },
    { type: 'separator' },
    { label: 'Continuar rodando ao fechar (no X)', type: 'checkbox', checked: prefs.tray, click: i => { prefs.tray = i.checked; savePrefs(); } },
    { label: 'Abrir junto com o Windows', type: 'checkbox', checked: startWithWindows(), enabled: app.isPackaged, click: i => { try { app.setLoginItemSettings({ openAtLogin: i.checked, args: ['--hidden'] }); } catch {} } },
    { type: 'separator' },
    { label: "Sair do Xodó'S", click: quitApp }
  ]);
}
function setupTray() {
  try {
    const img = nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 });
    tray = new Tray(img);
    tray.setToolTip("Xodó'S");
    tray.on('click', showWin);
    tray.on('double-click', showWin);
    tray.on('right-click', () => tray.popUpContextMenu(trayMenu()));
    tray.setContextMenu(null);
  } catch (err) { console.warn('bandeja', err && err.message); tray = null; }
}
let audio = null;
let chosen = null;
const fromSite = url => typeof url === 'string' && url.startsWith(SITE);
const sender = e => e && e.senderFrame && e.senderFrame.url && fromSite(e.senderFrame.url);

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 380, minHeight: 520,
    backgroundColor: '#ffe3f0', title: "Xodó'S", icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, spellcheck: true }
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => { if (!startHidden || !tray) win.show(); });
  win.loadURL(SITE);
  // fica só no Xodó'S; links de fora abrem no navegador
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!fromSite(url)) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); } });
  // grava o que o site guardou (tema, preferências) antes de fechar: o Chromium escreve isso no disco com atraso
  win.on('close', e => {
    try { session.defaultSession.flushStorageData(); } catch {}
    // no X: esconde e continua rodando na bandeja (perto do relógio), igual o Discord
    if (!quitting && prefs.tray && tray) {
      e.preventDefault(); win.hide();
      if (!prefs.trayTipShown) {
        prefs.trayTipShown = true; savePrefs();
        try { tray.displayBalloon({ title: "O Xodó'S continua aberto", content: 'Ele fica aqui do lado do relógio. Clique com o botão direito no ícone para sair de vez.', iconType: 'info' }); } catch {}
      }
    }
  });
  win.on('closed', () => { stopAudio(); win = null; });
}

function setupPermissions() {
  const allowed = ['media', 'notifications', 'clipboard-sanitized-write', 'fullscreen', 'display-capture', 'speaker-selection', 'pointerLock'];
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => cb(allowed.includes(perm) && fromSite(details.requestingUrl || wc.getURL())));
  // a checagem chega com a origem terminando em "/" (ex.: https://mariitcastro.github.io/): sem isso a lista de microfones vinha vazia
  const sameOrigin = o => typeof o === 'string' && o.replace(/\/+$/, '') === ORIGIN;
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin, details) => allowed.includes(perm) && (sameOrigin(origin) || fromSite(origin) || sameOrigin(details && details.securityOrigin) || fromSite(details && details.requestingUrl)));
  // a tela/janela escolhida no seletor do Xodó'S; o som vem separado pelo xodos-audio.exe
  session.defaultSession.setDisplayMediaRequestHandler(async (req, cb) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
      const src = sources.find(s => s.id === chosen) || sources.find(s => s.id.startsWith('screen:'));
      cb(src ? { video: src } : {});
    } catch { cb({}); }
  });
}

ipcMain.handle('xd:sources', async e => {
  if (!sender(e)) return [];
  const list = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: true });
  return list.filter(s => s.name && !/^Xodó'S$/.test(s.name)).map(s => ({
    id: s.id, name: s.name, screen: s.id.startsWith('screen:'),
    thumb: s.thumbnail && !s.thumbnail.isEmpty() ? s.thumbnail.toDataURL() : null,
    icon: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.toDataURL() : null
  }));
});
ipcMain.handle('xd:choose', (e, id) => { if (sender(e)) chosen = String(id || ''); return true; });

function stopAudio() { if (audio) { try { audio.kill(); } catch {} audio = null; } }
ipcMain.handle('xd:audio-stop', e => { if (sender(e)) stopAudio(); return true; });
ipcMain.handle('xd:audio-start', (e, opts) => {
  if (!sender(e)) return { ok: false, error: 'origem' };
  stopAudio();
  const exe = app.isPackaged ? path.join(process.resourcesPath, 'xodos-audio.exe') : path.join(__dirname, 'native', 'xodos-audio.exe');
  const hwnd = opts && /^\d+$/.test(String(opts.hwnd || '')) ? String(opts.hwnd) : null;
  // "computador todo": tudo menos o próprio Xodó'S (as vozes da call saem do app, então ninguém se ouve)
  const args = hwnd ? ['--hwnd', hwnd] : ['--exclude-pid', String(process.pid)];
  return new Promise(resolve => {
    let p;
    try { p = spawn(exe, args, { windowsHide: true }); } catch (err) { return resolve({ ok: false, error: 'abrir ' + err.message }); }
    audio = p;
    let started = false, errText = '';
    const done = r => { if (!started) { started = true; resolve(r); } };
    p.stdout.on('data', b => { if (win && !win.isDestroyed() && audio === p) win.webContents.send('xd:pcm', b); });
    p.stderr.on('data', b => {
      const t = b.toString();
      if (/(^|\n)OK/.test(t)) done({ ok: true });
      const m = t.match(/ERR ([^\n]+)/); if (m) { errText = m[1].trim(); done({ ok: false, error: errText }); }
    });
    p.on('error', err => done({ ok: false, error: err.message }));
    p.on('exit', () => { if (audio === p) audio = null; done({ ok: false, error: errText || 'saiu' }); if (win && !win.isDestroyed()) win.webContents.send('xd:audio-ended', errText); });
    setTimeout(() => done({ ok: false, error: 'demorou' }), 8000);
  });
});

app.on('second-instance', () => showWin());

// aviso do Windows quando chega mensagem com o app escondido/sem foco
let lastNotif = null;
ipcMain.handle('xd:notify', (e, o) => {
  if (!sender(e) || !Notification.isSupported() || !o) return false;
  if (win && win.isVisible() && win.isFocused()) return false;
  const view = o.view && typeof o.view === 'object' ? { kind: String(o.view.kind || ''), id: String(o.view.id || '') } : null;
  try {
    const n = new Notification({ title: String(o.title || "Xodó'S").slice(0, 80), body: String(o.body || '').slice(0, 200), icon: path.join(__dirname, 'icon.png'), silent: true });
    n.on('click', () => { showWin(); if (view && win && !win.isDestroyed()) win.webContents.send('xd:notify-click', view); });
    n.show(); lastNotif = n;
    if (win && !win.isFocused()) win.flashFrame(true);
  } catch { return false; }
  return true;
});
ipcMain.handle('xd:show', e => { if (sender(e)) showWin(); return true; });

// entrar na conta do YouTube (Premium = sem anúncios no "Assistir junto"): a sessão é a mesma do app,
// então o vídeo dentro do Xodó'S já reconhece a conta. O Google recusa login em apps com "Electron" no nome do navegador.
let ytWin = null;
const chromeUA = () => session.defaultSession.getUserAgent().replace(/\s(Electron|xodos-desktop|Xodos)\/\S+/gi, '');
ipcMain.handle('xd:yt-login', e => {
  if (!sender(e)) return false;
  if (ytWin && !ytWin.isDestroyed()) { ytWin.focus(); return true; }
  ytWin = new BrowserWindow({ width: 520, height: 720, parent: win || undefined, title: 'Entrar no YouTube', icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  ytWin.webContents.setUserAgent(chromeUA());
  ytWin.webContents.setWindowOpenHandler(({ url }) => { ytWin.loadURL(url); return { action: 'deny' }; });
  const okHost = u => { try { const h = new URL(u).hostname; return /(^|\.)(google\.com|youtube\.com|gstatic\.com|google\.com\.br|googleusercontent\.com)$/.test(h); } catch { return false; } };
  ytWin.webContents.on('will-navigate', (ev, url) => { if (!okHost(url)) { ev.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); } });
  let done = false;
  ytWin.webContents.on('did-navigate', async (_ev, url) => {
    if (done || !/^https:\/\/(www\.|m\.)?youtube\.com\/?(\?|$|feed)/.test(url)) return;
    const c = await session.defaultSession.cookies.get({ url: 'https://www.youtube.com', name: 'LOGIN_INFO' }).catch(() => []);
    if (!c.length) return;
    done = true; setTimeout(() => { if (ytWin && !ytWin.isDestroyed()) ytWin.close(); }, 600);
    if (win && !win.isDestroyed()) win.webContents.send('xd:yt-login');
  });
  ytWin.on('closed', () => { ytWin = null; });
  ytWin.loadURL('https://accounts.google.com/ServiceLogin?service=youtube&hl=pt-BR&continue=' + encodeURIComponent('https://www.youtube.com/'));
  return true;
});
// atualização automática da "casca" do app: baixa sozinha em segundo plano e instala ao fechar
// (ou na hora, se a pessoa clicar em "Reiniciar" no aviso do Xodó'S)
let updateReady = false;
function setupUpdates() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('error', err => { console.warn('atualização', err && err.message); try { if (win && !win.isDestroyed()) win.webContents.send('xd:update-error', String(err && err.message || err).slice(0, 300)); } catch {} });
  autoUpdater.on('update-downloaded', () => { updateReady = true; if (win && !win.isDestroyed()) win.webContents.send('xd:update-ready'); });
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 15000);
  setInterval(check, 4 * 60 * 60 * 1000);
}
ipcMain.handle('xd:update-status', e => sender(e) && updateReady);
ipcMain.handle('xd:version', e => sender(e) ? app.getVersion() : '');
ipcMain.handle('xd:update-install', e => { if (sender(e) && updateReady) { quitting = true; stopAudio(); setImmediate(() => autoUpdater.quitAndInstall(true, true)); } return true; });

app.whenReady().then(() => { loadPrefs(); setupPermissions(); setupTray(); createWindow(); setupUpdates(); });
app.on('window-all-closed', () => { stopAudio(); app.quit(); });
app.on('before-quit', () => { quitting = true; try { session.defaultSession.flushStorageData(); } catch {} stopAudio(); });
setInterval(() => { try { session.defaultSession.flushStorageData(); } catch {} }, 60 * 1000);
