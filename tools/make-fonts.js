'use strict';
// Tasarım paketlerinin yazı tiplerini node_modules'tan app/fonts'a kopyalar ve
// app/fonts.css dosyasını üretir (Latin + Türkçe karakterleri içeren Latin Extended alt kümeleri).
//   node tools/make-fonts.js
const fs = require('fs');
const path = require('path');

const FONTS = [
  ['Manrope', 'manrope'],
  ['Plus Jakarta Sans', 'plus-jakarta-sans'],
  ['Space Grotesk', 'space-grotesk'],
  ['Outfit', 'outfit'],
  ['Playfair Display', 'playfair-display'],
  ['JetBrains Mono', 'jetbrains-mono'],
  ['Lora', 'lora'],
];

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'app', 'fonts');
fs.mkdirSync(path.join(outDir, 'licenses'), { recursive: true });

let css = '/* Bu dosya tools/make-fonts.js tarafından üretilir. Yazı tipleri SIL Open Font License\n   ile lisanslıdır; lisans metinleri fonts/licenses klasöründedir. */\n';
for (const [family, pkg] of FONTS) {
  const dir = path.join(root, 'node_modules', '@fontsource-variable', pkg);
  const index = fs.readFileSync(path.join(dir, 'index.css'), 'utf8');
  const weight = /font-weight:\s*([\d ]+);/.exec(index)[1].trim();
  for (const subset of ['latin-ext', 'latin']) {
    const file = `${pkg}-${subset}-wght-normal.woff2`;
    // index.css içinde bu dosyanın @font-face bloğundaki unicode-range satırı
    const block = index.slice(index.indexOf(file));
    const range = /unicode-range:\s*([^;]+);/.exec(block)[1].trim();
    fs.copyFileSync(path.join(dir, 'files', file), path.join(outDir, `${pkg}-${subset}.woff2`));
    css += `@font-face { font-family: "${family}"; src: url("fonts/${pkg}-${subset}.woff2") format("woff2-variations"); font-weight: ${weight}; font-style: normal; font-display: swap; unicode-range: ${range}; }\n`;
  }
  fs.copyFileSync(path.join(dir, 'LICENSE'), path.join(outDir, 'licenses', `${pkg}.txt`));
}
fs.writeFileSync(path.join(root, 'app', 'fonts.css'), css);
console.log(`fonts ok: ${FONTS.length} aile, ${fs.readdirSync(outDir).filter(f => f.endsWith('.woff2')).length} dosya`);
