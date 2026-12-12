'use strict';
// Görev çubuğu düğmeleri testi: düğmelerin kurulduğunu, çalma durumuna göre güncellendiğini
// ve pencere gizlenip gösterilince yeniden kurulduğunu doğrular; simgeleri PNG olarak kaydeder.
//   RAI_TEST=1 THUMB_OUT=<klasör> electron tools/thumbar-test.js
const { app, nativeImage } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const out = process.env.THUMB_OUT || os.tmpdir();
const profile = path.join(os.tmpdir(), 'rai-music-thumbar');
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(profile, { recursive: true });
fs.writeFileSync(path.join(profile, 'tray-hint'), '1');
app.setPath('userData', profile);

const log = (name, value) => console.log(`THUMB ${name} ${JSON.stringify(value)}`);
let main = null;

app.on('browser-window-created', (_event, win) => {
  const wc = win.webContents;
  wc.setAudioMuted(true);
  win.setPosition(-4000, 60);
  wc.once('did-finish-load', async () => {
    const js = code => wc.executeJavaScript(code, true);
    try {
      await sleep(1500);
      log('idle', main.debug().thumbar);

      // Simgeleri yan yana, koyu ve açık zemin üzerinde tek görüntüye dök (8x büyütülmüş).
      const names = ['prev', 'play', 'pause', 'next'];
      for (const name of names) fs.writeFileSync(path.join(out, `thumb-${name}.png`), main.glyphPng(name));
      log('glyphs', names.map(n => { const s = nativeImage.createFromBuffer(main.glyphPng(n)).getSize(); return `${n}:${s.width}x${s.height}`; }));

      await js(`document.querySelector('#search').value = 'https://www.youtube.com/watch?v=K4DyBUG242c'; document.querySelector('#search-form').requestSubmit();`);
      await sleep(400);
      await js(`document.querySelector('.modal').requestSubmit();`);
      await sleep(7000);
      log('playing', main.debug());

      win.hide();
      await sleep(500);
      win.show();
      await sleep(800);
      log('afterShow', main.debug().thumbar);
    } catch (err) {
      log('ERROR', err.message);
    }
    app.quit();
  });
});

main = require('../main.js');
