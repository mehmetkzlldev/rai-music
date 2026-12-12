'use strict';
// Uçtan uca test: uygulamayı ayrı bir profil klasörüyle açar ve özellikleri arayüzden sürer.
// API anahtarı gereken adımlar için gerçek profildeki ŞİFRELİ anahtar dosyası (apikey.bin)
// ve onu çözen "Local State" test profiline kopyalanır; anahtarın kendisi okunmaz.
//   E2E_OUT=<klasör> electron tools/e2e.js
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const out = process.env.E2E_OUT || os.tmpdir();
const profile = path.join(os.tmpdir(), 'rai-music-e2e');
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(profile, { recursive: true });
const real = path.join(process.env.APPDATA || '', 'Rai Music');
for (const file of ['apikey.bin', 'Local State']) {
  try { fs.copyFileSync(path.join(real, file), path.join(profile, file)); } catch { /* anahtarsız devam */ }
}
app.setPath('userData', profile);

const errors = [];
const log = (name, value) => console.log(`E2E ${name} ${JSON.stringify(value)}`);

app.on('browser-window-created', (_event, win) => {
  const wc = win.webContents;
  wc.setAudioMuted(true);
  wc.on('console-message', (_e, level, message, line, source) => {
    if (level >= 3 && /localhost/.test(source || '')) errors.push(`${message} (${path.basename(source)}:${line})`);
  });
  wc.once('did-finish-load', async () => {
    const js = code => wc.executeJavaScript(code, true);
    const shot = async name => fs.writeFileSync(path.join(out, `e2e-${name}.png`), (await wc.capturePage()).toPNG());
    const click = sel => js(`document.querySelector(${JSON.stringify(sel)}).click()`);
    const menuClick = text => js(`[...document.querySelectorAll('#menu .menu-item')].find(b => b.textContent.includes(${JSON.stringify(text)}))?.click()`);
    const search = async q => {
      await js(`document.querySelector('#search').value = ${JSON.stringify(q)}; document.querySelector('#search-form').requestSubmit();`);
      await sleep(4000);
    };
    try {
      await sleep(3500);
      log('home', await js(`({ h1: document.querySelector('#view h1').textContent, cards: document.querySelectorAll('#view .card').length, keyCard: !!document.querySelector('.info-card') })`));

      await click('[data-go=browse]');
      await sleep(300);
      log('browse', await js(`({ genres: document.querySelectorAll('.genre').length })`));

      await search('hermes 2.0');
      log('search', await js(`({ rows: document.querySelectorAll('#view .row').length, tabs: document.querySelectorAll('.tabs.big .tab').length, artistLinks: document.querySelectorAll('#view .row .sub-link').length, first: document.querySelector('#view .row-title')?.textContent })`));

      // Sanatçı sayfası + takip
      await js(`document.querySelector('#view .row .sub-link').click()`);
      await sleep(5000);
      log('artist', await js(`({ h1: document.querySelector('#view h1')?.textContent, sub: document.querySelector('.col-sub')?.textContent, sections: [...document.querySelectorAll('#view .section h2')].map(e => e.textContent), rows: document.querySelectorAll('#view .row').length, error: document.querySelector('#view .empty.err')?.textContent || null })`));
      await js(`[...document.querySelectorAll('.col-acts .btn')].find(b => b.textContent.includes('Takip'))?.click()`);
      await sleep(300);
      await shot('artist');
      log('follow', await js(`({ library: [...document.querySelectorAll('#pl-list .pl-item')].map(e => e.textContent), chips: !document.querySelector('#lib-chips').hidden })`));

      // Arama sekmeleri
      await click('#nav-back');
      await sleep(600);
      await js(`[...document.querySelectorAll('.tabs.big .tab')].find(b => b.textContent === 'Sanatçılar').click()`);
      await sleep(4000);
      log('artistTab', await js(`({ cards: document.querySelectorAll('#view .card').length })`));
      await js(`[...document.querySelectorAll('.tabs.big .tab')].find(b => b.textContent === 'Çalma listeleri').click()`);
      await sleep(4000);
      log('playlistTab', await js(`({ cards: document.querySelectorAll('#view .card').length })`));

      // Uzak liste → kitaplığa kaydet → sürükleyerek sırala
      await js(`document.querySelector('#view .card')?.click()`);
      await sleep(6000);
      log('remote', await js(`({ h1: document.querySelector('#view h1')?.textContent, rows: document.querySelectorAll('#view .row').length, error: document.querySelector('#view .empty.err')?.textContent || null })`));
      await js(`[...document.querySelectorAll('.col-acts .btn')].find(b => b.textContent.includes('Kitaplığa'))?.click()`);
      await sleep(600);
      const before = await js(`[...document.querySelectorAll('#view .row-title')].slice(0, 3).map(e => e.textContent.slice(0, 24))`);
      await js(`(() => {
        const rows = document.querySelectorAll('#view .row');
        if (rows.length < 3) return;
        const dt = new DataTransfer();
        const r = rows[2].getBoundingClientRect();
        rows[0].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
        rows[2].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientY: r.bottom - 2 }));
        rows[2].dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientY: r.bottom - 2 }));
      })()`);
      await sleep(400);
      log('reorder', { before, after: await js(`[...document.querySelectorAll('#view .row-title')].slice(0, 3).map(e => e.textContent.slice(0, 24))`), draggable: await js(`document.querySelector('#view .row')?.getAttribute('draggable')`) });

      // Filtre ve sıralama
      await js(`(() => { const f = document.querySelector('.col-acts input.field'); if (!f) return; f.value = 'zzzzqq'; f.dispatchEvent(new Event('input')); })()`);
      await sleep(200);
      log('filter', await js(`({ rows: document.querySelectorAll('#view .row').length, empty: document.querySelector('#view .empty strong')?.textContent || null })`));
      await js(`(() => { const f = document.querySelector('.col-acts input.field'); if (!f) return; f.value = ''; f.dispatchEvent(new Event('input')); })()`);

      // Çalma + sıra
      await js(`document.querySelector('#view .row')?.click()`);
      await sleep(7000);
      log('play', await js(`({ title: document.querySelector('#bar-title').textContent.slice(0, 30), time: document.querySelector('#t-cur').textContent, queue: document.querySelector('#queue-info').textContent, clear: !document.querySelector('#queue-clear').hidden, artistBtn: !document.querySelector('#bar-sub').disabled })`));

      // Şarkı radyosu
      await js(`document.querySelector('#view .row.active .more, #view .row .more')?.click()`);
      await sleep(200);
      log('menu', await js(`[...document.querySelectorAll('#menu .menu-item')].map(b => b.textContent)`));
      await menuClick('radyosuna');
      await sleep(9000);
      log('radio', await js(`({ queue: document.querySelector('#queue-info').textContent, title: document.querySelector('#bar-title').textContent.slice(0, 30), time: document.querySelector('#t-cur').textContent })`));
      await shot('main');

      // Geçmiş sekmesi
      await click('#queue-tabs [data-tab=history]');
      log('history', await js(`({ items: document.querySelectorAll('#queue .q-item').length })`));
      await click('#queue-tabs [data-tab=queue]');

      // Uyku zamanlayıcısı
      await click('#sleep-btn');
      await sleep(200);
      const sleepItems = await js(`[...document.querySelectorAll('#menu .menu-item')].map(b => b.textContent)`);
      await menuClick('5 dakika');
      log('sleep', { items: sleepItems, on: await js(`document.querySelector('#sleep-btn').classList.contains('on')`), title: await js(`document.querySelector('#sleep-btn').title`) });

      // Kısayollar
      await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', ctrlKey: true, bubbles: true }))`);
      await sleep(200);
      log('shortcuts', await js(`({ rows: document.querySelectorAll('.keys dt').length })`));
      await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);

      // Mini oynatıcı
      await click('#mini-btn');
      await sleep(1200);
      log('mini', { size: win.getSize(), top: win.isAlwaysOnTop(), cls: await js(`document.body.className`), modal: await js(`!!document.querySelector('.modal')`), playing: await js(`document.querySelector('#btn-play').getAttribute('aria-label')`) });
      await shot('mini');
      await click('#mini-btn');
      await sleep(1200);
      log('miniOff', { size: win.getSize(), top: win.isAlwaysOnTop() });

      // Tam ekran
      await click('#full-btn');
      await sleep(1800);
      log('full', { fullscreen: win.isFullScreen(), cls: await js(`document.querySelector('#app').classList.contains('full')`) });
      await shot('full');
      await click('#full-btn');
      await sleep(1500);
      log('fullOff', { fullscreen: win.isFullScreen(), cls: await js(`document.querySelector('#app').classList.contains('full')`) });

      // Otomatik radyo: tek şarkılık sıra bitince devam etmeli
      await js(`document.querySelector('#search').value = 'https://www.youtube.com/watch?v=K4DyBUG242c'; document.querySelector('#search-form').requestSubmit();`);
      await sleep(400);
      await js(`document.querySelector('.modal').requestSubmit();`);
      await sleep(7000);
      const single = await js(`document.querySelector('#queue-info').textContent`);
      await js(`(() => { const s = document.querySelector('#seek'); s.value = 995; s.dispatchEvent(new Event('change')); })()`);
      await sleep(14000);
      log('autoplay', { before: single, after: await js(`document.querySelector('#queue-info').textContent`), title: await js(`document.querySelector('#bar-title').textContent.slice(0, 30)`), playing: await js(`document.querySelector('#btn-play').getAttribute('aria-label')`) });

      await click('[data-go=home]');
      await sleep(2500);
      await shot('home');
      log('homeAfter', await js(`({ tiles: document.querySelectorAll('.tile').length, sections: [...document.querySelectorAll('#view .section h2')].map(e => e.textContent) })`));
    } catch (err) {
      log('ERROR', err.message);
    }
    log('consoleErrors', errors.slice(0, 10));
    app.quit();
  });
});

require('../main.js');
