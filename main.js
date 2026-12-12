'use strict';
const { app, BrowserWindow, ipcMain, shell, globalShortcut, safeStorage, session, net, dialog, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { startServer } = require('./server');

// Sıradaki şarkı kullanıcı tıklaması olmadan başlayabilsin.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Medya tuşlarını Chromium yerine biz yönetiyoruz (ileri/geri kendi sıramızda çalışsın).
// RAI_TEST: testlerde pencere başka pencerelerin arkasındayken de çizilsin (ekran görüntüsü için).
app.commandLine.appendSwitch('disable-features',
  ['HardwareMediaKeyHandling', ...(process.env.RAI_TEST ? ['CalculateNativeWinOcclusion'] : [])].join(','));

// Görev çubuğu ve kısayolların doğru gruplanması için (kurulumdaki appId ile aynı).
app.setAppUserModelId('com.raimusic.app');

let win = null;
let origin = '';

const userFile = name => path.join(app.getPath('userData'), name);

// Arayüzün açmasına izin verilen dış adresler.
const OPEN_HOSTS = new Set([
  'www.youtube.com', 'youtube.com', 'youtu.be', 'music.youtube.com',
  'console.cloud.google.com', 'developers.google.com',
]);

function httpsUrl(url) {
  try { const u = new URL(url); return u.protocol === 'https:' ? u : null; } catch { return null; }
}

// Yalnızca kendi arayüzümüzün ana çerçevesinden gelen IPC çağrılarını kabul et
// (YouTube iframe'i aynı pencerede çalışıyor).
const trusted = e =>
  !!e.senderFrame && e.senderFrame === e.sender.mainFrame && e.senderFrame.url.startsWith(origin + '/');

function readKey() {
  try {
    const buf = fs.readFileSync(userFile('apikey.bin'));
    if (buf[0] === 1 && safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(buf.subarray(1));
    if (buf[0] === 0) return buf.subarray(1).toString('utf8');
  } catch { /* dosya yok */ }
  return '';
}

function writeKey(key) {
  const file = userFile('apikey.bin');
  if (!key) { fs.rmSync(file, { force: true }); return; }
  const body = safeStorage.isEncryptionAvailable()
    ? Buffer.concat([Buffer.from([1]), safeStorage.encryptString(key)])
    : Buffer.concat([Buffer.from([0]), Buffer.from(key, 'utf8')]);
  fs.writeFileSync(file, body);
}

ipcMain.handle('state:load', e => {
  if (!trusted(e)) return null;
  try { return fs.readFileSync(userFile('state.json'), 'utf8'); } catch { return null; }
});

ipcMain.handle('state:save', (e, raw) => {
  if (!trusted(e) || typeof raw !== 'string' || raw.length > 2e7) return false;
  const file = userFile('state.json');
  fs.writeFileSync(file + '.tmp', raw);
  fs.renameSync(file + '.tmp', file);
  return true;
});

ipcMain.handle('key:get', e => (trusted(e) ? readKey() : ''));

ipcMain.handle('key:set', (e, key) => {
  if (!trusted(e) || typeof key !== 'string' || key.length > 200) return false;
  writeKey(key.trim());
  return true;
});

// Anahtarsız başlık/kanal bilgisi: YouTube'un resmi oEmbed uç noktası.
ipcMain.handle('oembed', async (e, id) => {
  if (!trusted(e) || typeof id !== 'string' || !/^[\w-]{11}$/.test(id)) return null;
  try {
    const target = encodeURIComponent('https://www.youtube.com/watch?v=' + id);
    const res = await net.fetch('https://www.youtube.com/oembed?format=json&url=' + target);
    if (!res.ok) return null;
    const data = await res.json();
    return { title: String(data.title || ''), author: String(data.author_name || '') };
  } catch { return null; }
});

// Kitaplık yedeği: dosya yeri her zaman kullanıcının seçtiği yerdir (sistem penceresi).
const BACKUP_FILTERS = [{ name: 'Rai Music yedeği', extensions: ['json'] }];

ipcMain.handle('backup:export', async (e, raw) => {
  if (!trusted(e) || !win || typeof raw !== 'string' || raw.length > 2e7) return null;
  const stamp = new Date().toISOString().slice(0, 10);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Kitaplığı dışa aktar',
    defaultPath: path.join(app.getPath('documents'), `rai-music-yedek-${stamp}.json`),
    filters: BACKUP_FILTERS,
  });
  if (canceled || !filePath) return null;
  fs.writeFileSync(filePath, raw);
  return path.basename(filePath);
});

ipcMain.handle('backup:import', async e => {
  if (!trusted(e) || !win) return null;
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Kitaplığı içe aktar',
    defaultPath: app.getPath('documents'),
    filters: BACKUP_FILTERS,
    properties: ['openFile'],
  });
  if (canceled || !filePaths[0]) return null;
  if (fs.statSync(filePaths[0]).size > 2e7) return { error: 'Dosya çok büyük.' };
  return { raw: fs.readFileSync(filePaths[0], 'utf8') };
});

ipcMain.handle('open', (e, url) => {
  if (!trusted(e)) return false;
  const u = httpsUrl(url);
  if (!u || !OPEN_HOSTS.has(u.hostname)) return false;
  shell.openExternal(u.href);
  return true;
});

// Mini oynatıcı: pencereyi küçültüp her zaman üstte tutar; kapatınca eski boyuta döner.
// Pencere çerçevesi (zemin ve başlık çubuğu düğmeleri) seçili tasarım paketinin renklerini kullanır.
// Son renkler saklanır; bir sonraki açılışta pencere doğrudan o renklerle açılır.
const HEX = /^#[0-9a-f]{6}$/i;
function loadChrome() {
  try {
    const saved = JSON.parse(fs.readFileSync(userFile('chrome.json'), 'utf8'));
    if (HEX.test(saved.bg) && HEX.test(saved.symbol)) return { bg: saved.bg, symbol: saved.symbol };
  } catch { /* ilk açılış */ }
  return { bg: '#060606', symbol: '#f5f5f5' };
}
let chrome = loadChrome();
const overlay = height => ({ color: chrome.bg, symbolColor: chrome.symbol, height });

ipcMain.on('theme:chrome', (e, colors) => {
  if (!trusted(e) || !colors || !HEX.test(colors.bg) || !HEX.test(colors.symbol)) return;
  chrome = { bg: colors.bg, symbol: colors.symbol };
  if (win && !win.isDestroyed()) {
    win.setBackgroundColor(chrome.bg);
    win.setTitleBarOverlay(overlay(normalBounds ? 30 : 56));
  }
  try { fs.writeFileSync(userFile('chrome.json'), JSON.stringify(chrome)); } catch { /* yazılamazsa yalnızca açılış rengi eski kalır */ }
});
let normalBounds = null;
let wasMaximized = false;

ipcMain.handle('window:mini', (e, on) => {
  if (!trusted(e) || !win) return false;
  if (on && !normalBounds) {
    wasMaximized = win.isMaximized();
    if (wasMaximized) win.unmaximize();
    if (win.isFullScreen()) win.setFullScreen(false);
    normalBounds = win.getBounds();
    win.setMinimumSize(340, 150);
    win.setSize(400, 156);
    win.setMaximizable(false);
    win.setAlwaysOnTop(true, 'floating');
    win.setTitleBarOverlay(overlay(30));
  } else if (!on && normalBounds) {
    win.setAlwaysOnTop(false);
    win.setMaximizable(true);
    win.setMinimumSize(1080, 640);
    win.setBounds(normalBounds);
    if (wasMaximized) win.maximize();
    win.setTitleBarOverlay(overlay(56));
    normalBounds = null;
  }
  return true;
});

// Reklam engelleyici (ağ katmanı): reklam ve izleme sunucularına giden istekler iptal edilir.
const AD_HOSTS = /(^|\.)(doubleclick\.net|googlesyndication\.com|googleadservices\.com|googletagservices\.com|googletagmanager\.com|google-analytics\.com|adservice\.google\.com|imasdk\.googleapis\.com|moatads\.com)$/i;
const AD_PATHS = /\/pagead\/|\/api\/stats\/ads|\/get_midroll_|\/ad_break|\/pcs\/activeview|[?&]adformat=/i;
const PLAYER_HOSTS = /(^|\.)(youtube\.com|youtube-nocookie\.com|google\.com)$/i;

function isAdRequest(url) {
  try {
    const u = new URL(url);
    if (AD_HOSTS.test(u.hostname)) return true;
    return PLAYER_HOSTS.test(u.hostname) && AD_PATHS.test(u.pathname + u.search);
  } catch { return false; }
}

function installAdBlock() {
  if (process.env.RAI_ADBLOCK === '0') return; // teşhis için kapatılabilir
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, done) => {
    done({ cancel: isAdRequest(details.url) });
  });
}

/* ---------- Sistem tepsisi ve arka planda çalma ---------- */

let tray = null;
let isQuitting = false;
let background = true;   // pencere kapanınca tepside çalmaya devam et (Ayarlar'dan değişir)
let nowPlaying = { title: '', artist: '', playing: false };

const clip = (text, max) => (text.length > max ? text.slice(0, max - 1) + '…' : text);
const menuText = text => clip(text, 60).replace(/&/g, '&&'); // "&" menüde kısayol işareti sayılmasın

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function refreshTray() {
  if (!tray || tray.isDestroyed()) return;
  const send = cmd => () => { if (win) win.webContents.send('media', cmd); };
  const has = !!nowPlaying.title;
  tray.setToolTip(has ? clip(`${nowPlaying.title} · ${nowPlaying.artist}`, 120) : 'Rai Music');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: has ? menuText(nowPlaying.title) : 'Bir şey çalmıyor', enabled: false },
    ...(has && nowPlaying.artist ? [{ label: menuText(nowPlaying.artist), enabled: false }] : []),
    { type: 'separator' },
    { label: nowPlaying.playing ? 'Duraklat' : 'Çal', enabled: has, click: send('toggle') },
    { label: 'Sonraki', enabled: has, click: send('next') },
    { label: 'Önceki', enabled: has, click: send('prev') },
    { type: 'separator' },
    { label: 'Rai Music’i göster', click: showWindow },
    { label: 'Çıkış', click: () => { isQuitting = true; app.quit(); } },
  ]));
}

function createTray() {
  const image = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png'));
  if (image.isEmpty()) return;
  tray = new Tray(image.resize({ width: 32, height: 32, quality: 'best' }));
  tray.on('click', showWindow);
  refreshTray();
}

// Pencere ilk kez tepsiye gizlendiğinde bir kereliğine haber ver.
function hintOnce() {
  const marker = userFile('tray-hint');
  if (!tray || fs.existsSync(marker)) return;
  try { fs.writeFileSync(marker, '1'); } catch { /* yazılamazsa ipucu bir daha gösterilir */ }
  tray.displayBalloon({
    title: 'Rai Music arka planda',
    content: 'Müzik çalmaya devam ediyor. Tamamen kapatmak için tepsi simgesine sağ tıkla → Çıkış.',
    iconType: 'info',
  });
}

/* ---------- Görev çubuğu önizleme düğmeleri (Önceki · Çal/Duraklat · Sonraki) ---------- */

// Simgeler dosyadan değil, burada çizilir: beyaz şekil + koyu ince çerçeve
// (açık ve koyu görev çubuğunda da okunur). 32×32 piksel, 2x ölçek → 16×16 mantıksal.
const glyphs = new Map();
function glyph(name) {
  if (glyphs.has(name)) return glyphs.get(name);
  const SIZE = 32;
  const SUB = 4; // kenar yumuşatma için piksel başına 4×4 örnek
  const tri = (ax, ay, bx, by, cx, cy) => (x, y) => {
    const s1 = (x - bx) * (ay - by) - (ax - bx) * (y - by);
    const s2 = (x - cx) * (by - cy) - (bx - cx) * (y - cy);
    const s3 = (x - ax) * (cy - ay) - (cx - ax) * (y - ay);
    return !((s1 < 0 || s2 < 0 || s3 < 0) && (s1 > 0 || s2 > 0 || s3 > 0));
  };
  const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;
  const shapes = {
    play: [tri(10, 6, 10, 26, 26, 16)],
    pause: [rect(8, 7, 14, 25), rect(18, 7, 24, 25)],
    next: [tri(6, 7, 6, 25, 20, 16), rect(21, 7, 26, 25)],
    prev: [tri(26, 7, 26, 25, 12, 16), rect(6, 7, 11, 25)],
  }[name];
  const inside = (x, y) => shapes.some(f => f(x, y));
  const RING = [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6], [1.1, 1.1], [-1.1, 1.1], [1.1, -1.1], [-1.1, -1.1]];
  const near = (x, y) => RING.some(([dx, dy]) => inside(x + dx, y + dy));

  const pixels = Buffer.alloc(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      let fill = 0;
      let edge = 0;
      for (let sy = 0; sy < SUB; sy++) {
        for (let sx = 0; sx < SUB; sx++) {
          const px = x + (sx + 0.5) / SUB;
          const py = y + (sy + 0.5) / SUB;
          if (inside(px, py)) fill++;
          else if (near(px, py)) edge++;
        }
      }
      const white = fill / (SUB * SUB);
      const dark = (edge / (SUB * SUB)) * 0.6;
      const i = (y * SIZE + x) * 4;
      const value = Math.round(255 * white + 18 * dark); // önceden çarpılmış alfa (BGRA)
      pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
      pixels[i + 3] = Math.round(255 * Math.min(1, white + dark));
    }
  }
  const image = nativeImage.createFromBitmap(pixels, { width: SIZE, height: SIZE, scaleFactor: 2 });
  glyphs.set(name, image);
  return image;
}

let thumbarOk = false;
function refreshThumbar() {
  if (process.platform !== 'win32' || !win || win.isDestroyed()) return;
  const send = cmd => () => { if (win) win.webContents.send('media', cmd); };
  const flags = nowPlaying.title ? [] : ['disabled'];
  thumbarOk = win.setThumbarButtons([
    { tooltip: 'Önceki', icon: glyph('prev'), flags, click: send('prev') },
    { tooltip: nowPlaying.playing ? 'Duraklat' : 'Çal', icon: glyph(nowPlaying.playing ? 'pause' : 'play'), flags, click: send('toggle') },
    { tooltip: 'Sonraki', icon: glyph('next'), flags, click: send('next') },
  ]);
}

ipcMain.on('player:now', (e, info) => {
  if (!trusted(e) || !info || typeof info !== 'object') return;
  nowPlaying = {
    title: typeof info.title === 'string' ? info.title.slice(0, 300) : '',
    artist: typeof info.artist === 'string' ? info.artist.slice(0, 200) : '',
    playing: !!info.playing,
  };
  refreshTray();
  refreshThumbar();
});

ipcMain.on('settings:background', (e, on) => {
  if (trusted(e)) background = !!on;
});

function createWindow() {
  const icon = path.join(__dirname, 'build', 'icon.png');
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 640,
    show: false,
    title: 'Rai Music',
    backgroundColor: chrome.bg,
    icon: fs.existsSync(icon) ? icon : undefined,
    titleBarStyle: 'hidden',
    titleBarOverlay: overlay(56),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // preload.js oynatıcı çerçevesinde de çalışsın (reklam ayıklayıcı için).
      // Uygulama API'si yine yalnızca ana çerçeveye verilir.
      nodeIntegrationInSubFrames: true,
      // Pencere gizliyken de zamanlayıcılar yavaşlamasın (sıradaki şarkıya geçiş gecikmesin).
      backgroundThrottling: false,
    },
  });
  win.removeMenu();

  // Oynatıcıdaki bağlantılar (ör. "YouTube'da izle") varsayılan tarayıcıda açılır.
  win.webContents.setWindowOpenHandler(({ url }) => {
    const u = httpsUrl(url);
    if (u) shell.openExternal(u.href);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(origin + '/')) e.preventDefault();
  });

  win.once('ready-to-show', () => win.show());
  // Görev çubuğu düğmeleri pencere her gösterildiğinde yeniden kurulur
  // (pencere tepsiye gizlenince Windows bunları kaldırır).
  win.on('show', () => setTimeout(refreshThumbar, 150));
  // Kapat düğmesi: arka planda çalma açıksa pencere tepsiye gizlenir, müzik sürer.
  win.on('close', e => {
    if (isQuitting || !background || !tray || tray.isDestroyed()) return;
    e.preventDefault();
    win.hide();
    hintOnce();
  });
  win.on('closed', () => { win = null; });
  win.loadURL(origin + '/');
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Kısayola yeniden tıklanırsa (uygulama tepsideyken) pencere geri gelir.
  app.on('second-instance', showWindow);
  app.on('before-quit', () => { isQuitting = true; });

  app.whenReady().then(async () => {
    const { port } = await startServer(path.join(__dirname, 'app'));
    // Kaynak ham IP (127.0.0.1) olursa oynatıcı, hak sahibi kısıtlı müzik videolarını
    // "kullanılamıyor" diye reddediyor; alan adı (localhost) ile aynı videolar çalıyor.
    origin = `http://localhost:${port}`;

    // Tam ekran ve panoya yazma ("bağlantıyı kopyala") dışında hiçbir izin verilmez.
    const allowed = new Set(['fullscreen', 'clipboard-sanitized-write']);
    session.defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(allowed.has(permission)));

    installAdBlock();
    createWindow();
    createTray();

    const keys = { MediaPlayPause: 'toggle', MediaNextTrack: 'next', MediaPreviousTrack: 'prev' };
    for (const [key, cmd] of Object.entries(keys)) {
      globalShortcut.register(key, () => { if (win) win.webContents.send('media', cmd); });
    }
  });

  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (tray && !tray.isDestroyed()) tray.destroy();
  });
}

// Testler için durum özeti (bkz. tools/).
if (process.env.RAI_TEST) {
  module.exports = {
    debug: () => ({ tray: !!tray && !tray.isDestroyed(), background, nowPlaying, thumbar: thumbarOk }),
    glyphPng: name => glyph(name).toPNG({ scaleFactor: 2 }),
  };
}
