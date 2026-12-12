'use strict';
// Sistem tepsisi ve arka planda çalma testi.
//   RAI_TEST=1 electron tools/tray-test.js
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const profile = path.join(os.tmpdir(), 'rai-music-tray');
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(profile, { recursive: true });
fs.writeFileSync(path.join(profile, 'tray-hint'), '1'); // testte bildirim balonu çıkmasın
app.setPath('userData', profile);

const log = (name, value) => console.log(`TRAY ${name} ${JSON.stringify(value)}`);
let main = null;

app.on('will-quit', () => log('quit', 'ok'));

app.on('browser-window-created', (_event, win) => {
  const wc = win.webContents;
  wc.setAudioMuted(true);
  win.setPosition(-4000, 60); // kullanıcının ekranını meşgul etmesin
  wc.once('did-finish-load', async () => {
    const js = code => wc.executeJavaScript(code, true);
    const time = () => js(`document.querySelector('#t-cur').textContent`);
    try {
      await sleep(1500);
      log('start', main.debug());

      await js(`document.querySelector('#search').value = 'https://www.youtube.com/watch?v=K4DyBUG242c'; document.querySelector('#search-form').requestSubmit();`);
      await sleep(400);
      await js(`document.querySelector('.modal').requestSubmit();`);
      await sleep(7000);
      log('playing', main.debug().nowPlaying);

      // Kapat düğmesi → tepsiye gizlenmeli, çalmaya devam etmeli
      win.close();
      await sleep(600);
      const t1 = await time();
      await sleep(4000);
      log('hidden', { destroyed: win.isDestroyed(), visible: win.isVisible(), t1, t2: await time() });

      // Tepsi menüsü komutları (aynı kanal): duraklat → çal
      wc.send('media', 'toggle');
      await sleep(1200);
      const paused = main.debug().nowPlaying.playing;
      wc.send('media', 'toggle');
      await sleep(1500);
      log('trayToggle', { afterPause: paused, afterPlay: main.debug().nowPlaying.playing });

      // Gizliyken şarkı bitince sıradakine geçmeli (tek şarkı → otomatik radyo)
      await js(`(() => { const s = document.querySelector('#seek'); s.value = 995; s.dispatchEvent(new Event('change')); })()`);
      await sleep(15000);
      log('hiddenNext', { queue: await js(`document.querySelector('#queue-info').textContent`), now: main.debug().nowPlaying, visible: win.isVisible() });

      // Kısayola yeniden tıklama → pencere geri gelmeli
      app.emit('second-instance');
      await sleep(500);
      log('shown', { visible: win.isVisible() });

      // Arka planda çalma kapalıyken kapat → uygulama tamamen kapanmalı
      await js(`window.rai.setBackground(false)`);
      await sleep(300);
      log('backgroundOff', main.debug().background);
      win.close();
      await sleep(1500);
      log('ERROR', 'uygulama kapanmadı');
      app.quit();
    } catch (err) {
      log('ERROR', err.message);
      app.quit();
    }
  });
});

main = require('../main.js');
