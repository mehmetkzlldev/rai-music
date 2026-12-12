'use strict';
// Mini oynatıcı ve kısayol penceresi için kısa test.
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const profile = path.join(os.tmpdir(), 'rai-music-mini');
fs.rmSync(profile, { recursive: true, force: true });
app.setPath('userData', profile);

app.on('browser-window-created', (_event, win) => {
  const wc = win.webContents;
  wc.setAudioMuted(true);
  wc.once('did-finish-load', async () => {
    const js = code => wc.executeJavaScript(code, true);
    try {
      await sleep(1500);
      console.log('MINI direct ' + JSON.stringify(await js(`window.rai.mini(true).then(r => ({ ok: r }), e => ({ err: String(e) }))`)));
      await sleep(800);
      console.log('MINI size ' + JSON.stringify({ size: win.getSize(), top: win.isAlwaysOnTop(), min: win.getMinimumSize() }));
      await js(`window.rai.mini(false)`);
      await sleep(800);
      console.log('MINI restored ' + JSON.stringify({ size: win.getSize(), top: win.isAlwaysOnTop() }));

      await js(`document.querySelector('#mini-btn').click()`);
      await sleep(1200);
      console.log('MINI button ' + JSON.stringify({ size: win.getSize(), top: win.isAlwaysOnTop(), cls: await js(`document.body.className`) }));
      if (process.env.MINI_OUT) fs.writeFileSync(process.env.MINI_OUT, (await wc.capturePage()).toPNG());
      await js(`document.querySelector('#mini-btn').click()`);
      await sleep(1000);

      await js(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', ctrlKey: true, bubbles: true }))`);
      await sleep(300);
      console.log('KEYS ' + JSON.stringify(await js(`({ rows: document.querySelectorAll('.keys dt').length })`)));
    } catch (err) {
      console.log('MINI error ' + err.message);
    }
    app.quit();
  });
});

require('../main.js');
