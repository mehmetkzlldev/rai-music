'use strict';
// Arama kalitesi testi: tür kartı ("Spor") ve düz arama sonuçlarını listeler; çocuk içeriği,
// 1 dakikadan kısa ve 15 dakikadan uzun kayıtların ayıklandığını sayar.
// API anahtarı gerekir (şifreli anahtar dosyası gerçek profilden test profiline kopyalanır;
// anahtarın kendisi okunmaz). Her arama 100 kota birimi harcar.
//   RAI_TEST=1 electron tools/search-test.js
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const profile = path.join(os.tmpdir(), 'rai-music-search');
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(profile, { recursive: true });
fs.writeFileSync(path.join(profile, 'tray-hint'), '1');
const real = path.join(process.env.APPDATA || '', 'Rai Music');
for (const file of ['apikey.bin', 'Local State']) {
  try { fs.copyFileSync(path.join(real, file), path.join(profile, file)); } catch { /* anahtarsız: test atlanır */ }
}
app.setPath('userData', profile);

app.on('browser-window-created', (_event, win) => {
  const wc = win.webContents;
  wc.setAudioMuted(true);
  win.setPosition(-4000, 60);
  wc.once('did-finish-load', async () => {
    const js = code => wc.executeJavaScript(code, true);
    const results = () => js(`(() => {
      const secs = s => s.split(':').reduce((t, n) => t * 60 + Number(n), 0);
      const rows = [...document.querySelectorAll('#view .row')].map(r => ({
        title: r.querySelector('.row-title').textContent.slice(0, 52),
        dur: r.querySelector('.row-dur').textContent,
      }));
      return {
        h1: document.querySelector('#view h1')?.textContent,
        count: rows.length,
        kids: rows.filter(r => /çocuk|kids|bebek|ninni/i.test(r.title)).length,
        short: rows.filter(r => r.dur.includes(':') && secs(r.dur) < 60).length,
        long: rows.filter(r => r.dur.includes(':') && secs(r.dur) > 900).length,
        first: rows.slice(0, 12).map(r => r.dur + '  ' + r.title),
        error: document.querySelector('#view .empty')?.textContent || null,
      };
    })()`);
    try {
      await sleep(3000);
      await js(`document.querySelector('.modal .btn.primary')?.click()`);
      await js(`document.querySelector('[data-go=browse]').click()`);
      await sleep(400);
      // Tür kartı: bilinen bir şarkıdan üretilen karışım (çıkış şarkısı araması + karışım okuma)
      await js(`[...document.querySelectorAll('.genre')].find(g => g.textContent === 'Spor').click()`);
      await sleep(14000);
      console.log('SEARCH genre ' + JSON.stringify(await results(), null, 1));

      await js(`document.querySelector('#search').value = 'spor'; document.querySelector('#search-form').requestSubmit();`);
      await sleep(6000);
      console.log('SEARCH plain ' + JSON.stringify(await results(), null, 1));
    } catch (err) {
      console.log('SEARCH error ' + err.message);
    }
    app.quit();
  });
});

require('../main.js');
