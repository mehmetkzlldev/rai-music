'use strict';
// Teşhis: verilen video kimliklerini uygulamada sırayla çaldırır, her biri için
// oynatıcının bildirdiği oynatılabilirlik durumunu yazdırır.
//   PROBE_IDS=id1,id2 electron tools/probe.js
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const ids = (process.env.PROBE_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
const profile = path.join(os.tmpdir(), 'rai-music-probe');
fs.rmSync(profile, { recursive: true, force: true });
app.setPath('userData', profile);

app.on('browser-window-created', (_event, win) => {
  const wc = win.webContents;
  wc.setAudioMuted(true);
  wc.once('did-finish-load', async () => {
    const js = code => wc.executeJavaScript(code, true);
    try {
      await sleep(1500);
      for (const id of ids) {
        await js(`document.querySelector('#search').value = 'https://www.youtube.com/watch?v=${id}';
                  document.querySelector('#search-form').requestSubmit();`);
        await sleep(400);
        await js(`document.querySelector('.modal')?.requestSubmit();`);
        await sleep(Number(process.env.PROBE_WAIT) || 8000);
        const ui = await js(`({
          title: document.querySelector('#bar-title').textContent.slice(0, 40),
          time: document.querySelector('#t-cur').textContent,
          play: document.querySelector('#btn-play').getAttribute('aria-label'),
          toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ') || null,
          modal: document.querySelector('.modal .status')?.textContent || null,
        })`);
        await js(`document.querySelector('.modal') && document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));`);
        const frame = wc.mainFrame.framesInSubtree.find(f => { try { return /(^|\.)youtube\.com$/.test(new URL(f.url).hostname); } catch { return false; } });
        const status = frame ? await frame.executeJavaScript(`(() => {
          const p = document.getElementById('movie_player');
          const r = p && p.getPlayerResponse ? p.getPlayerResponse() : null;
          const s = r && r.playabilityStatus;
          return { id: r && r.videoDetails && r.videoDetails.videoId, status: s && s.status, reason: s && s.reason,
                   embeddable: s && s.playableInEmbed, state: p && p.getPlayerState && p.getPlayerState(), frame: location.href.slice(0, 90) };
        })()`) : 'no frame';
        console.log('PROBE ' + id + ' ui=' + JSON.stringify(ui) + ' player=' + JSON.stringify(status));
      }
    } catch (err) {
      console.log('PROBE error ' + err.message);
    }
    app.quit();
  });
});

require('../main.js');
