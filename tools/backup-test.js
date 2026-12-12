'use strict';
// Yedek mantığı testi: içe aktarma doğrulaması, birleştirme ve dışa aktarma biçimi.
// (Sistem dosya pencereleri bu testte açılmaz.)
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const profile = path.join(os.tmpdir(), 'rai-music-backup');
fs.rmSync(profile, { recursive: true, force: true });
app.setPath('userData', profile);
const errors = [];

app.on('browser-window-created', (_event, win) => {
  const wc = win.webContents;
  wc.setAudioMuted(true);
  win.setPosition(-4000, 60);
  wc.on('console-message', (_e, level, message, line, source) => { if (level >= 3) errors.push(`${message} (${path.basename(source || '')}:${line})`); });
  wc.once('did-finish-load', async () => {
    const js = code => wc.executeJavaScript(code, true);
    try {
      await sleep(1500);
      const result = await js(`(async () => {
        const L = await import('/js/library.js');
        const track = (id, title) => ({ id, title, channel: 'Kanal', channelId: 'UC1hoezfTCfK2SqH4KyNdGPA', thumb: 'x', duration: 100 });
        const backup = {
          app: 'rai-music', version: 1,
          liked: [track('K4DyBUG242c', 'Bir'), track('9OuvUfaQJ-c', 'İki'), { id: 'bozuk' }, null],
          playlists: [
            { id: 'pabc12345', name: 'Yedek listesi', tracks: [track('QUXOUzZGdQM', 'Üç'), { id: '<script>' }], pinned: true },
            { id: '../kötü', name: 'x', tracks: [] },
          ],
          artists: [{ id: 'UC1hoezfTCfK2SqH4KyNdGPA', name: 'Sanatçı', thumb: 'http://kotu.example/x.png' }, { id: 5 }],
          audio: { enabled: true, preset: 'bass', bands: [6, 5, 4, 2, 0, 0, 0, 0, 0, 99], preamp: 'x', crossfeed: 30 },
        };
        const first = L.importLibrary(backup);
        const second = L.importLibrary(backup);      // aynı yedek ikinci kez: hiçbir şey eklenmemeli
        let rejected = '';
        try { L.importLibrary({ app: 'başka' }); } catch (e) { rejected = e.message; }
        const out = L.exportLibrary();
        return {
          first, second, rejected,
          exportKeys: Object.keys(out),
          hasApiKey: JSON.stringify(out).includes('apiKey'),
          liked: out.liked.map(t => t.title),
          playlist: out.playlists.map(p => ({ name: p.name, tracks: p.tracks.length, pinned: p.pinned })),
          artistThumb: out.artists[0].thumb,
          audioBands: out.audio.bands, audioPreamp: out.audio.preamp,
        };
      })()`);
      console.log('BACKUP ' + JSON.stringify(result));
      await sleep(400);
      console.log('BACKUP ui ' + JSON.stringify(await js(`({
        sidebar: [...document.querySelectorAll('#pl-list .pl-item')].map(e => e.textContent),
        likedCount: document.querySelector('#liked-count').textContent,
      })`)));
      await js(`document.querySelector('#settings-btn').click()`);
      await sleep(300);
      console.log('BACKUP settings ' + JSON.stringify(await js(`[...document.querySelectorAll('.modal .btn.small')].map(b => b.textContent)`)));
      console.log('BACKUP bridge ' + JSON.stringify(await js(`({ export: typeof window.rai.exportBackup, import: typeof window.rai.importBackup })`)));
    } catch (err) {
      console.log('BACKUP error ' + err.message);
    }
    console.log('BACKUP consoleErrors ' + JSON.stringify(errors.slice(0, 6)));
    app.quit();
  });
});

require('../main.js');
