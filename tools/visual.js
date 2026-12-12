'use strict';
// Görsel kontrol: birkaç ekranın görüntüsünü kaydeder (arama yapmaz; kota harcaması çok düşük).
//   RAI_TEST=1 VIS_OUT=<klasör> electron tools/visual.js
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const out = process.env.VIS_OUT || os.tmpdir();
const profile = path.join(os.tmpdir(), 'rai-music-visual');
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(profile, { recursive: true });
const real = path.join(process.env.APPDATA || '', 'Rai Music');
for (const file of ['apikey.bin', 'Local State']) {
  try { fs.copyFileSync(path.join(real, file), path.join(profile, file)); } catch { /* anahtarsız devam */ }
}
app.setPath('userData', profile);

app.on('browser-window-created', (_event, win) => {
  const wc = win.webContents;
  wc.setAudioMuted(true);
  win.setPosition(-4000, 60); // kullanıcının ekranını meşgul etmesin
  wc.once('did-finish-load', async () => {
    const js = code => wc.executeJavaScript(code, true);
    const shot = async name => fs.writeFileSync(path.join(out, `vis-${name}.png`), (await wc.capturePage()).toPNG());
    const menuClick = text => js(`[...document.querySelectorAll('#menu .menu-item')].find(b => b.textContent.includes(${JSON.stringify(text)}))?.click()`);
    const cardMenu = n => js(`document.querySelectorAll('#view .card')[${n}]?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 300 }))`);
    try {
      await sleep(3500);
      // Kitaplığı doldur: 5 şarkıyı yeni listeye ekle, birini beğen, bir sanatçıyı takip et.
      await cardMenu(0); await sleep(150); await menuClick('Çalma listesine ekle'); await sleep(150); await menuClick('Yeni çalma listesi'); await sleep(200);
      await js(`document.querySelector('.modal input').value = 'Gece sürüşü'; document.querySelector('.modal').requestSubmit();`);
      await sleep(300);
      for (let i = 1; i < 5; i++) { await cardMenu(i); await sleep(150); await menuClick('Çalma listesine ekle'); await sleep(150); await menuClick('Gece sürüşü'); await sleep(150); }
      await cardMenu(2); await sleep(150); await menuClick('Beğenilenlere ekle'); await sleep(150);
      await cardMenu(0); await sleep(150); await menuClick('Sanatçıya git');
      await sleep(5000);
      await js(`[...document.querySelectorAll('.col-acts .btn')].find(b => b.textContent.includes('Takip'))?.click()`);
      await js(`document.querySelector('#view .row')?.click()`);
      await sleep(5000);
      await shot('artist');

      await js(`document.querySelector('#pl-list .pl-item')?.click()`);
      await sleep(800);
      await shot('playlist');

      await js(`document.querySelector('[data-go=browse]').click()`);
      await sleep(500);
      await shot('browse');

      await js(`document.querySelector('[data-go=home]').click()`);
      const scroll = () => js(`({ top: document.querySelector('#view').scrollTop, active: document.activeElement?.className || document.activeElement?.tagName })`);
      await sleep(150);
      console.log('VIS scroll@150 ' + JSON.stringify(await scroll()));
      await sleep(2350);
      console.log('VIS scroll@2500 ' + JSON.stringify(await scroll()));
      await shot('home');

      await js(`document.querySelector('#mini-btn').click()`);
      await sleep(3200);
      await shot('mini');
      await js(`document.querySelector('#mini-btn').click()`);
      await sleep(800);
      console.log('VIS done');
    } catch (err) {
      console.log('VIS error ' + err.message);
    }
    app.quit();
  });
});

require('../main.js');
