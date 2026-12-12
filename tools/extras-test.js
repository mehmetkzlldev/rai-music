'use strict';
// Yüksek çözünürlüklü görseller, ses efektleri (hız/yankı/8D/karaoke), A-B tekrar ve
// istatistik sayfası testi.
//   RAI_TEST=1 EXTRA_OUT=<klasör> electron tools/extras-test.js
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const out = process.env.EXTRA_OUT || os.tmpdir();
const profile = path.join(os.tmpdir(), 'rai-music-extras');
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(profile, { recursive: true });
fs.writeFileSync(path.join(profile, 'tray-hint'), '1');
app.setPath('userData', profile);

const errors = [];
const log = (name, value) => console.log(`EXTRA ${name} ${JSON.stringify(value)}`);

app.on('browser-window-created', (_event, win) => {
  const wc = win.webContents;
  wc.setAudioMuted(true);
  win.setPosition(-4000, 60);
  wc.on('console-message', (_e, level, message, line, source) => { if (level >= 3 && /localhost/.test(source || '')) errors.push(`${message} (${path.basename(source)}:${line})`); });
  wc.once('did-finish-load', async () => {
    const js = code => wc.executeJavaScript(code, true);
    const shot = async name => fs.writeFileSync(path.join(out, `extra-${name}.png`), (await wc.capturePage()).toPNG());
    const video = () => {
      const frame = wc.mainFrame.framesInSubtree.find(f => { try { return new URL(f.url).hostname.endsWith('youtube.com'); } catch { return false; } });
      return frame ? frame.executeJavaScript(`(() => { const v = document.querySelector('video'); return v ? { rate: v.playbackRate, pitchLock: v.preservesPitch, t: Math.round(v.currentTime * 10) / 10 } : null; })()`) : null;
    };
    const chip = text => js(`[...document.querySelectorAll('.modal .chip')].find(b => b.textContent === ${JSON.stringify(text)}).click()`);
    try {
      await sleep(1500);
      await js(`document.querySelector('#search').value = 'https://www.youtube.com/watch?v=K4DyBUG242c'; document.querySelector('#search-form').requestSubmit();`);
      await sleep(400);
      await js(`document.querySelector('.modal').requestSubmit();`);
      await sleep(7000);

      // Görseller
      await js(`document.querySelector('[data-go=home]').click()`);
      await sleep(2500);
      log('images', await js(`({
        card: (i => i && { src: i.src.split('/').pop(), w: i.naturalWidth, letterbox: i.classList.contains('letterbox') })(document.querySelector('#view .card-cover img')),
        cover: (i => ({ src: i.src.split('/').pop(), w: i.naturalWidth, letterbox: i.classList.contains('letterbox') }))(document.querySelector('#cover-img')),
      })`));

      // Efektler
      log('rateBefore', await video());
      await js(`document.querySelector('#audio-btn').click()`);
      await sleep(400);
      log('fxChips', await js(`[...document.querySelectorAll('.modal .audio-sec')].map(s => s.querySelector('h3').textContent)`));
      await chip('Slowed + Reverb');
      await sleep(3000);
      log('slowed', { video: await video(), status: await js(`document.querySelector('.modal .check small').textContent`), title: await js(`document.querySelector('#audio-btn').title`) });
      await shot('effects');
      await chip('Sped up');
      await sleep(2000);
      log('spedUp', await video());
      await chip('8D ses');
      await sleep(1500);
      const t8 = await js(`document.querySelector('#t-cur').textContent`);
      await chip('Karaoke');
      await sleep(1500);
      log('8d+karaoke', { video: await video(), t8, t: await js(`document.querySelector('#t-cur').textContent`) });
      await chip('Yok');
      await sleep(1500);
      log('none', await video());
      await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);

      // A-B tekrar
      await js(`document.querySelector('#ab-btn').click()`);
      const a = (await video()).t;
      await sleep(3000);
      await js(`document.querySelector('#ab-btn').click()`);
      await sleep(400);
      const band = await js(`(b => ({ hidden: b.hidden, left: b.style.left, width: b.style.width }))(document.querySelector('#ab-band'))`);
      const times = [];
      for (let i = 0; i < 8; i++) { await sleep(1000); times.push((await video()).t); }
      log('loop', { a, band, times, cls: await js(`document.querySelector('#ab-btn').className`) });
      await js(`document.querySelector('#ab-btn').click()`);
      await sleep(300);
      log('loopOff', await js(`({ hidden: document.querySelector('#ab-band').hidden, cls: document.querySelector('#ab-btn').className })`));

      // Engelleme + sırayı kaydet düğmesi
      log('misc', await js(`(async () => {
        const L = await import('/js/library.js');
        L.toggleBlock('9OuvUfaQJ-c');
        return { blocked: L.isBlocked('9OuvUfaQJ-c'), queueSaveHidden: document.querySelector('#queue-save').hidden };
      })()`));

      // İstatistikler
      await js(`document.querySelector('[data-go=stats]').click()`);
      await sleep(600);
      log('stats', await js(`({
        cards: [...document.querySelectorAll('.stat-card')].map(c => c.textContent),
        bars: document.querySelectorAll('.chart-col').length,
        rows: document.querySelectorAll('#view .row').length,
        plays: document.querySelector('.row-plays')?.textContent,
        artists: [...document.querySelectorAll('.rank')].map(r => r.textContent),
      })`));
      await shot('stats');
      await js(`document.querySelector('[data-go=home]').click()`);
      await sleep(2500);
      await shot('home');
    } catch (err) {
      log('ERROR', err.message);
    }
    log('consoleErrors', errors.slice(0, 8));
    app.quit();
  });
});

require('../main.js');
