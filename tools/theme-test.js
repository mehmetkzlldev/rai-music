'use strict';
// Tasarım paketleri testi: ilk açılışta seçici çıkıyor mu, her paket uygulanıyor mu,
// seçim ve pencere renkleri kaydediliyor mu. Her paketin ekran görüntüsünü kaydeder.
//   RAI_TEST=1 THEME_OUT=<klasör> electron tools/theme-test.js
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const out = process.env.THEME_OUT || os.tmpdir();
const profile = path.join(os.tmpdir(), 'rai-music-theme');
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(profile, { recursive: true });
fs.writeFileSync(path.join(profile, 'tray-hint'), '1');
const real = path.join(process.env.APPDATA || '', 'Rai Music');
for (const file of ['apikey.bin', 'Local State']) {
  try { fs.copyFileSync(path.join(real, file), path.join(profile, file)); } catch { /* anahtarsız devam */ }
}
app.setPath('userData', profile);

const errors = [];
const log = (name, value) => console.log(`THEME ${name} ${JSON.stringify(value)}`);

app.on('browser-window-created', (_event, win) => {
  const wc = win.webContents;
  wc.setAudioMuted(true);
  win.setPosition(-4000, 60);
  wc.on('console-message', (_e, level, message, line, source) => { if (level >= 3 && /localhost/.test(source || '')) errors.push(`${message} (${path.basename(source)}:${line})`); });
  wc.once('did-finish-load', async () => {
    const js = code => wc.executeJavaScript(code, true);
    const shot = async name => fs.writeFileSync(path.join(out, `theme-${name}.png`), (await wc.capturePage()).toPNG());
    try {
      await sleep(3000);
      const ids = await js(`[...document.querySelectorAll('.theme-card')].map(c => c.dataset.theme)`);
      log('firstRun', { title: await js(`document.querySelector('.modal h2')?.textContent`), cards: ids.length, selected: await js(`document.querySelectorAll('.theme-card.active').length`) });
      await shot('picker');

      // Seçiciyi kapat, bir şarkı çaldır (ekranlar dolu görünsün), sonra her paketi sırayla uygula.
      await js(`document.querySelector('.modal .btn.primary').click()`);
      await sleep(300);
      log('afterClose', await js(`({ theme: document.documentElement.dataset.theme, modal: !!document.querySelector('.modal') })`));
      await js(`document.querySelector('#view .card')?.click()`);
      await sleep(6000);

      const results = [];
      for (const id of ids) {
        await js(`document.querySelector('[data-go=settings]').click()`);
        await sleep(300);
        await js(`document.querySelector('.theme-card[data-theme="${id}"]').click()`);
        await sleep(300);
        await js(`document.querySelector('[data-go=home]').click()`);
        await sleep(900);
        results.push(await js(`(() => { const cs = getComputedStyle(document.documentElement); return '${id}:' + document.documentElement.dataset.theme + ':' + cs.getPropertyValue('--bg').trim() + ':' + getComputedStyle(document.body).fontFamily.split(',')[0]; })()`));
        await shot(id);
      }
      log('applied', results);

      // Ayarlar sayfası: bölümler, anahtar (toggle) kaydı, sağ üstteki çarkla açılış
      await js(`document.querySelector('.theme-card[data-theme="mat"]') || document.querySelector('[data-go=settings]').click()`);
      await sleep(300);
      await js(`document.querySelector('.theme-card[data-theme="altin"]').click()`);
      await sleep(400);
      const page = await js(`({
        cards: [...document.querySelectorAll('.set-card h2')].map(e => e.textContent),
        themes: document.querySelectorAll('.set-card .theme-card').length,
        active: document.querySelector('.theme-card.active')?.dataset.theme,
        sidebarActive: document.querySelector('.side-link[data-go=settings]').classList.contains('active'),
      })`);
      await js(`document.querySelector('.set-card .check input').click()`); // Otomatik çalma: kapat
      await shot('settings');
      await js(`document.querySelector('[data-go=home]').click()`);
      await sleep(300);
      await js(`document.querySelector('#settings-btn').click()`);
      await sleep(300);
      log('settings', { ...page, viaGear: await js(`document.querySelector('#view h1').textContent`), autoplayBox: await js(`document.querySelector('.set-card .check input').checked`) });
      await js(`document.querySelector('.theme-card[data-theme="kar"]').click()`);
      await sleep(500);
      const saved = JSON.parse(fs.readFileSync(path.join(profile, 'state.json'), 'utf8'));
      log('saved', { theme: saved.settings.theme, chrome: JSON.parse(fs.readFileSync(path.join(profile, 'chrome.json'), 'utf8')), overlayBg: win.getBackgroundColor() });
    } catch (err) {
      log('ERROR', err.message);
    }
    log('consoleErrors', errors.slice(0, 8));
    app.quit();
  });
});

require('../main.js');
