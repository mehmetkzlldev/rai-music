'use strict';
// Ses motoru testi: bir şarkı çalar, ses ayarlarını açar, motorun etkinleştiğini ve
// analizöre gerçek ses ulaştığını (spektrum boş değil) doğrular; ekran görüntüsü alır.
//   RAI_TEST=1 AUDIO_OUT=<klasör> electron tools/audio-test.js
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const out = process.env.AUDIO_OUT || os.tmpdir();
const profile = path.join(os.tmpdir(), 'rai-music-audio');
fs.rmSync(profile, { recursive: true, force: true });
app.setPath('userData', profile);
const errors = [];

app.on('browser-window-created', (_event, win) => {
  const wc = win.webContents;
  wc.setAudioMuted(true);
  win.setPosition(-4000, 60); // kullanıcının ekranını meşgul etmesin
  wc.on('console-message', (_e, level, message, line, source) => { if (level >= 3) errors.push(`${message} (${path.basename(source || '')}:${line})`); });
  wc.once('did-finish-load', async () => {
    const js = code => wc.executeJavaScript(code, true);
    const shot = async name => fs.writeFileSync(path.join(out, `audio-${name}.png`), (await wc.capturePage()).toPNG());
    const panel = () => js(`(() => {
      const c = document.querySelector('.spectrum');
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let lit = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 20) lit++;
      return {
        status: document.querySelector('.modal .check small').textContent,
        spectrumPixels: lit,
        time: document.querySelector('#t-cur').textContent,
        playing: document.querySelector('#btn-play').getAttribute('aria-label'),
        button: document.querySelector('#audio-btn').classList.contains('on'),
      };
    })()`);
    try {
      await sleep(1500);
      await js(`document.querySelector('[data-go=browse]').click()`);
      await sleep(900);
      await shot('browse');

      await js(`document.querySelector('#search').value = 'https://www.youtube.com/watch?v=K4DyBUG242c'; document.querySelector('#search-form').requestSubmit();`);
      await sleep(400);
      await js(`document.querySelector('.modal').requestSubmit();`);
      await sleep(7000);
      console.log('AUDIO before ' + JSON.stringify(await js(`({ time: document.querySelector('#t-cur').textContent, playing: document.querySelector('#btn-play').getAttribute('aria-label') })`)));

      await js(`document.querySelector('#audio-btn').click()`);
      await sleep(500);
      console.log('AUDIO opened ' + JSON.stringify(await panel()));

      // Ön ayar seç → ses işleme kendiliğinden açılır
      await js(`(() => { const s = document.querySelector('.modal select'); s.value = 'bass'; s.dispatchEvent(new Event('change')); })()`);
      await sleep(4000);
      console.log('AUDIO bass ' + JSON.stringify(await panel()));
      console.log('AUDIO bands ' + JSON.stringify(await js(`[...document.querySelectorAll('.eq-band output')].map(o => o.textContent)`)));

      // Ortam profili + kulaklık ayarı
      await js(`[...document.querySelectorAll('.modal .chip')].find(b => b.textContent === 'Kulaklık').click()`);
      await sleep(1500);
      console.log('AUDIO env ' + JSON.stringify(await js(`({ crossfeed: document.querySelectorAll('.audio-row output')[1].textContent, level: document.querySelectorAll('.modal select')[1].value })`)));
      await shot('panel');

      // Kapat → aç: ayarlar korunuyor mu, ses akıyor mu
      await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await sleep(2500);
      const t1 = await js(`document.querySelector('#t-cur').textContent`);
      await sleep(3000);
      console.log('AUDIO closed ' + JSON.stringify({ t1, t2: await js(`document.querySelector('#t-cur').textContent`), button: await js(`document.querySelector('#audio-btn').classList.contains('on')`) }));

      // Sonraki şarkıda da etkin kalmalı
      await js(`document.querySelector('#search').value = 'https://www.youtube.com/watch?v=9OuvUfaQJ-c'; document.querySelector('#search-form').requestSubmit();`);
      await sleep(400);
      await js(`document.querySelector('.modal').requestSubmit();`);
      await sleep(7000);
      await js(`document.querySelector('#audio-btn').click()`);
      await sleep(2500);
      console.log('AUDIO nextTrack ' + JSON.stringify(await panel()));

      const saved = JSON.parse(fs.readFileSync(path.join(profile, 'state.json'), 'utf8'));
      console.log('AUDIO saved ' + JSON.stringify({ enabled: saved.settings.audio.enabled, preset: saved.settings.audio.preset, env: saved.settings.audio.env }));
    } catch (err) {
      console.log('AUDIO error ' + err.message);
    }
    console.log('AUDIO consoleErrors ' + JSON.stringify(errors.slice(0, 8)));
    app.quit();
  });
});

require('../main.js');
