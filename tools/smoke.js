'use strict';
// Duman testi: uygulamayı ayrı bir profil klasörüyle açar, bir video bağlantısı çaldırır,
// durumu yazdırır ve pencere görüntüsünü kaydeder.
//   SMOKE_OUT=<dosya.png> electron tools/smoke.js
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const profile = path.join(os.tmpdir(), 'rai-music-smoke');
fs.rmSync(profile, { recursive: true, force: true });
app.setPath('userData', profile);

app.on('browser-window-created', (_event, win) => {
  const wc = win.webContents;
  wc.setAudioMuted(true);
  wc.once('did-finish-load', async () => {
    const js = code => wc.executeJavaScript(code, true);
    try {
      await sleep(1500);
      await js(`document.querySelector('#search').value = 'https://www.youtube.com/watch?v=K4DyBUG242c';
                document.querySelector('#search-form').requestSubmit();`);
      await sleep(400);
      await js(`document.querySelector('.modal').requestSubmit();`);
      await sleep(9000);
      await js(`document.querySelector('#bar-like').click();`);
      const info = await js(`({
        bridge: !!window.rai,
        electronClass: document.body.classList.contains('electron'),
        title: document.querySelector('#bar-title').textContent,
        channel: document.querySelector('#bar-sub').textContent,
        time: document.querySelector('#t-cur').textContent,
        duration: document.querySelector('#t-dur').textContent,
        playButton: document.querySelector('#btn-play').getAttribute('aria-label'),
        liked: document.querySelector('#liked-count').textContent,
        modalStatus: document.querySelector('.modal .status')?.textContent || null,
        toast: document.querySelector('.toast')?.textContent || null,
      })`);
      console.log('SMOKE ' + JSON.stringify(info));

      // Oynatıcı çerçevesinde reklam verisi kalmış mı?
      const frame = wc.mainFrame.framesInSubtree.find(f => /(^|\.)youtube\.com$/.test(new URL(f.url).hostname));
      const ads = frame ? await frame.executeJavaScript(`(() => {
        const count = v => (Array.isArray(v) ? v.length : null);
        const p = document.getElementById('movie_player');
        const r = p && p.getPlayerResponse ? p.getPlayerResponse() : null;
        return {
          pruner: !('adPlacements' in JSON.parse('{"adPlacements":[1]}')),
          response: !!r,
          adPlacements: r && count(r.adPlacements),
          playerAds: r && count(r.playerAds),
          adSlots: r && count(r.adSlots),
        };
      })()`) : 'no frame';
      console.log('SMOKE ads ' + JSON.stringify(ads));
      if (process.env.SMOKE_OUT) fs.writeFileSync(process.env.SMOKE_OUT, (await wc.capturePage()).toPNG());
      await sleep(800);
      const file = path.join(profile, 'state.json');
      const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
      console.log('SMOKE saved ' + JSON.stringify(saved && { liked: saved.liked.length, recent: saved.recent.length, apiKey: saved.settings.apiKey }));
    } catch (err) {
      console.log('SMOKE error ' + err.message);
    }
    app.quit();
  });
});

require('../main.js');
