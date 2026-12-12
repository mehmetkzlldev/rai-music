'use strict';
// README için ekran görüntüleri üretir (docs/screenshots). Görüntülerde telifli kapak çıkmasın
// diye telifsiz müzik yayımlayan bir kanalın çalma listesi kullanılır; API anahtarı gerekmez.
//   RAI_TEST=1 electron tools/screenshots.js
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PLAYLIST = 'https://www.youtube.com/playlist?list=PLRBp0Fe2GpgnIh0AiYKh7o7HnYAej-5ph';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const out = path.join(__dirname, '..', 'docs', 'screenshots');
fs.mkdirSync(out, { recursive: true });
const profile = path.join(os.tmpdir(), 'rai-music-shots');
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(profile, { recursive: true });
fs.writeFileSync(path.join(profile, 'tray-hint'), '1');
app.setPath('userData', profile);

app.on('browser-window-created', (_event, win) => {
  const wc = win.webContents;
  wc.setAudioMuted(true);
  win.setPosition(-4000, 60);
  wc.once('did-finish-load', async () => {
    const js = code => wc.executeJavaScript(code, true);
    const shot = async name => {
      const file = path.join(out, `${name}.jpg`);
      fs.writeFileSync(file, (await wc.capturePage()).toJPEG(90));
      console.log(`SHOT ${name} ${Math.round(fs.statSync(file).size / 1024)} KB`);
    };
    const theme = async id => {
      await js(`document.querySelector('[data-go=settings]').click()`);
      await sleep(300);
      await js(`document.querySelector('.theme-card[data-theme="${id}"]').click()`);
      await sleep(300);
    };
    const playlist = async () => {
      await js(`document.querySelector('#pl-list .pl-item').click()`);
      await sleep(1200);
    };
    try {
      await sleep(3000);
      await js(`document.querySelector('.modal .btn.primary')?.click()`); // ilk açılış seçicisi: Mat Siyah kalsın
      await sleep(400);

      // Çalma listesini içe aktar
      await js(`document.querySelector('#import-btn').click()`);
      await sleep(300);
      await js(`(() => { const f = document.querySelectorAll('.modal input'); f[0].value = ${JSON.stringify(PLAYLIST)}; f[1].value = 'Telifsiz karışık'; document.querySelector('.modal').requestSubmit(); })()`);
      for (let i = 0; i < 90 && await js(`!!document.querySelector('.modal')`); i++) await sleep(1000);
      await sleep(800);
      console.log('SHOT import ' + JSON.stringify(await js(`({ h1: document.querySelector('#view h1')?.textContent, rows: document.querySelectorAll('#view .row').length })`)));

      await js(`document.querySelectorAll('#view .row')[2].click()`);
      await sleep(9000);
      await js(`document.querySelector('.row .like').click(); document.querySelectorAll('.row .like')[4].click();`);
      await shot('ana-ekran');

      // Ses ayarları (canlı spektrumla)
      await js(`document.querySelector('#audio-btn').click()`);
      await sleep(400);
      await js(`(() => { const s = document.querySelector('.modal select'); s.value = 'rock'; s.dispatchEvent(new Event('change')); })()`);
      await sleep(3500);
      await shot('ses-ayarlari');
      await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await sleep(300);

      // Ayarlar sayfası: tasarım paketleri
      await js(`document.querySelector('[data-go=settings]').click()`);
      await sleep(900);
      await shot('tasarim-paketleri');

      // Aynı ekran farklı paketlerle
      for (const id of ['altin', 'mor', 'kar']) {
        await theme(id);
        await playlist();
        await shot(`tasarim-${id}`);
      }

      await theme('okyanus');
      await js(`document.querySelector('[data-go=browse]').click()`);
      await sleep(1200);
      await shot('ara');
    } catch (err) {
      console.log('SHOT error ' + err.message);
    }
    app.quit();
  });
});

require('../main.js');
