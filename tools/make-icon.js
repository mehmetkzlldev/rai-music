'use strict';
// app/logo.svg dosyasından build/icon.png ve build/icon.ico üretir: `npm run icon`
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const SIZE = 256;

app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(__dirname, '..', 'app', 'logo.svg'), 'utf8')
    .replace('<svg ', `<svg width="${SIZE}" height="${SIZE}" `);
  const win = new BrowserWindow({ width: SIZE, height: SIZE, show: false, frame: false, transparent: true, useContentSize: true });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
    `<body style="margin:0;background:transparent;overflow:hidden">${svg}</body>`));
  await new Promise(resolve => setTimeout(resolve, 400));

  const image = await win.webContents.capturePage({ x: 0, y: 0, width: SIZE, height: SIZE });
  const png = image.resize({ width: SIZE, height: SIZE, quality: 'best' }).toPNG();

  // Tek görüntülü ICO: 6 baytlık başlık + 16 baytlık dizin + PNG verisi.
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2);            // tür: ikon
  head.writeUInt16LE(1, 4);            // görüntü sayısı
  head[6] = 0; head[7] = 0;            // 0 = 256 piksel
  head.writeUInt16LE(1, 10);           // renk düzlemi
  head.writeUInt16LE(32, 12);          // piksel başına bit
  head.writeUInt32LE(png.length, 14);  // veri boyutu
  head.writeUInt32LE(22, 18);          // veri konumu

  const out = path.join(__dirname, '..', 'build');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'icon.png'), png);
  fs.writeFileSync(path.join(out, 'icon.ico'), Buffer.concat([head, png]));
  console.log('icon ok', png.length);
  app.quit();
});
