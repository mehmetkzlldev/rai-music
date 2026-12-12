// Tasarım paketleri. Her paket styles.css'teki tema değişkenlerinin üzerine yazar:
// renkler, başlık ve gövde yazı tipi, arka plan ışık katmanları, buzlu cam paneller, köşe biçimleri.
// Pakete özel ek dokunuşlar (geçişli başlık, terminal imleci vb.) styles.css'te [data-theme] ile tanımlıdır.
import { state, saveState } from './store.js';
import { h, modal, toast } from './ui.js';

const FALLBACK = '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
const MANROPE = `"Manrope", ${FALLBACK}`;
const JAKARTA = `"Plus Jakarta Sans", ${FALLBACK}`;
const GROTESK = `"Space Grotesk", ${FALLBACK}`;
const OUTFIT = `"Outfit", ${FALLBACK}`;
const PLAYFAIR = '"Playfair Display", Georgia, serif';
const LORA = '"Lora", Georgia, serif';
const MONO = '"JetBrains Mono", Consolas, "Courier New", monospace';

// Yumuşak ışık lekesi: genişlik% yükseklik% · konum · renk
const orb = (size, at, color) => `radial-gradient(${size} at ${at}, ${color}, transparent 62%)`;

// Sabit konumlu küçük yıldızlar (her açılışta aynı).
function stars(count) {
  const layers = [];
  for (let i = 0; i < count; i++) {
    const rnd = n => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); };
    const size = (0.8 + rnd(1) * 1.1).toFixed(1);
    layers.push(`radial-gradient(${size}px ${size}px at ${(rnd(2) * 100).toFixed(1)}% ${(rnd(3) * 70).toFixed(1)}%, rgba(255, 255, 255, ${(0.35 + rnd(4) * 0.55).toFixed(2)}), transparent 100%)`);
  }
  return layers;
}

const layers = (...list) => list.flat().join(', ');

// ink / glow: "r, g, b"; k: ışık şiddeti; r: panel köşesi; rc: kart köşesi; rb: düğme köşesi;
// blur: buzlu cam (px); grain: film greni; head: başlık dolgusu (renk ya da geçiş).
export const THEMES = [
  {
    id: 'mat', name: 'Mat Siyah', desc: 'Mat siyah zemin, kalın beyaz yazı, yumuşak beyaz ışık',
    vars: {
      bg: '#060606', panel: '#0e0e0e', raised: '#171717', hover: '#202020', line: '#282828', track: '#343434',
      text: '#f1f1f1', muted: '#9c9c9c', dim: '#6c6c6c', accent: '#ffffff', onAccent: '#070707', grad: '#ffffff', head: '#f1f1f1',
      ink: '255, 255, 255', glow: '255, 255, 255', k: 1, r: 12, rc: 8, rb: 999, blur: 0, grain: 0.05,
      font: MANROPE, fontHead: MANROPE,
      ambient: layers(orb('70% 55%', '50% -12%', 'rgba(255, 255, 255, .055)'), '#060606'),
    },
  },
  {
    id: 'gece', name: 'Gece Mavisi', desc: 'Yıldızlı lacivert gökyüzü, buzlu cam paneller',
    vars: {
      bg: '#050912', panel: 'rgba(11, 19, 36, .62)', raised: '#121d33', hover: '#1a2844', line: '#24365a', track: '#2c4068',
      text: '#e8f0ff', muted: '#93a7c8', dim: '#61759a', accent: '#8ccbff', onAccent: '#04101f', grad: 'linear-gradient(135deg, #9fd4ff, #6b8cff)', head: 'linear-gradient(135deg, #ffffff, #8ccbff)',
      ink: '200, 220, 255', glow: '124, 196, 255', k: 1.3, r: 16, rc: 10, rb: 999, blur: 22, grain: 0.05,
      font: JAKARTA, fontHead: JAKARTA,
      ambient: layers(stars(26), orb('55% 45%', '8% -6%', 'rgba(91, 140, 255, .36)'), orb('45% 50%', '97% 6%', 'rgba(124, 196, 255, .2)'), orb('55% 45%', '60% 110%', 'rgba(92, 76, 220, .32)'), '#050912'),
    },
  },
  {
    id: 'mor', name: 'Neon Mor', desc: 'Mor ve pembe neon ışıklar, cam paneller',
    vars: {
      bg: '#0a0612', panel: 'rgba(20, 12, 36, .58)', raised: '#1d1232', hover: '#281a45', line: '#38275f', track: '#432f70',
      text: '#f3ecff', muted: '#ab9bd0', dim: '#7867a0', accent: '#c9a4ff', onAccent: '#16062e', grad: 'linear-gradient(135deg, #b77bff, #f472b6)', head: 'linear-gradient(120deg, #d6b8ff, #ff8fc8)',
      ink: '225, 205, 255', glow: '195, 140, 255', k: 1.6, r: 18, rc: 12, rb: 999, blur: 26, grain: 0.06,
      font: GROTESK, fontHead: GROTESK,
      ambient: layers(orb('48% 52%', '0% 0%', 'rgba(168, 85, 247, .42)'), orb('50% 55%', '100% 100%', 'rgba(236, 72, 153, .32)'), orb('38% 40%', '72% -6%', 'rgba(99, 102, 241, .26)'), '#0a0612'),
    },
  },
  {
    id: 'orman', name: 'Orman', desc: 'Sisli koyu yeşil, nane ışığı',
    vars: {
      bg: '#050a07', panel: 'rgba(11, 21, 15, .62)', raised: '#13221a', hover: '#1a2e23', line: '#254231', track: '#2c4e3a',
      text: '#eaf5ee', muted: '#95b6a4', dim: '#628270', accent: '#86ebae', onAccent: '#04150c', grad: 'linear-gradient(135deg, #8ff0b6, #3fc9c0)', head: 'linear-gradient(135deg, #f0fff5, #86ebae)',
      ink: '215, 245, 225', glow: '126, 231, 168', k: 1.2, r: 14, rc: 10, rb: 999, blur: 20, grain: 0.06,
      font: OUTFIT, fontHead: OUTFIT,
      ambient: layers(orb('60% 55%', '0% 105%', 'rgba(63, 201, 192, .24)'), orb('60% 50%', '92% -8%', 'rgba(126, 231, 168, .22)'), orb('40% 40%', '50% 50%', 'rgba(40, 110, 70, .18)'), 'linear-gradient(180deg, #07110b, #040906)'),
    },
  },
  {
    id: 'gunbatimi', name: 'Gün Batımı', desc: 'Ufukta turuncu-pembe ışık, sıcak tonlar',
    vars: {
      bg: '#0f0806', panel: 'rgba(28, 17, 13, .58)', raised: '#271913', hover: '#34221b', line: '#483026', track: '#583b2e',
      text: '#fff1e8', muted: '#cda998', dim: '#967464', accent: '#ffa56b', onAccent: '#2a0f02', grad: 'linear-gradient(135deg, #ffbe5c, #ff5f6d)', head: 'linear-gradient(120deg, #ffd9a0, #ff7a6b)',
      ink: '255, 225, 205', glow: '255, 150, 90', k: 1.3, r: 16, rc: 10, rb: 999, blur: 22, grain: 0.06,
      font: OUTFIT, fontHead: OUTFIT,
      ambient: layers(orb('62% 58%', '14% 112%', 'rgba(255, 120, 60, .46)'), orb('55% 55%', '88% 116%', 'rgba(255, 95, 109, .34)'), orb('50% 40%', '50% -10%', 'rgba(120, 60, 140, .28)'), '#0f0806'),
    },
  },
  {
    id: 'gul', name: 'Gül Kurusu', desc: 'Pudra pembesi, zarif serifli başlıklar',
    vars: {
      bg: '#100a0c', panel: 'rgba(28, 18, 22, .6)', raised: '#281b20', hover: '#35242b', line: '#49333c', track: '#593f4a',
      text: '#ffeef3', muted: '#cba6b3', dim: '#93727e', accent: '#f7abc3', onAccent: '#2b0a17', grad: 'linear-gradient(135deg, #fbc0d2, #d9779a)', head: 'linear-gradient(120deg, #fff0f5, #f7abc3)',
      ink: '255, 220, 232', glow: '245, 163, 189', k: 1.2, r: 22, rc: 16, rb: 999, blur: 22, grain: 0.06,
      font: MANROPE, fontHead: PLAYFAIR,
      ambient: layers(orb('52% 50%', '88% -4%', 'rgba(245, 163, 189, .28)'), orb('50% 55%', '0% 104%', 'rgba(217, 119, 154, .24)'), orb('36% 36%', '40% 40%', 'rgba(140, 70, 100, .14)'), '#100a0c'),
    },
  },
  {
    id: 'altin', name: 'Siyah Altın', desc: 'Siyah zemin, altın varak, keskin ve ağırbaşlı',
    vars: {
      bg: '#070605', panel: 'rgba(16, 14, 10, .7)', raised: '#19160f', hover: '#231f16', line: '#352d20', track: '#443a28',
      text: '#f6efe0', muted: '#b7a988', dim: '#80755a', accent: '#e8c46a', onAccent: '#1c1303', grad: 'linear-gradient(135deg, #f6e19c, #c49a37)', head: 'linear-gradient(120deg, #fbeab0, #d4a942)',
      ink: '255, 240, 205', glow: '232, 196, 106', k: 1.3, r: 6, rc: 4, rb: 4, blur: 18, grain: 0.07,
      font: MANROPE, fontHead: PLAYFAIR,
      ambient: layers(orb('70% 45%', '50% -12%', 'rgba(232, 196, 106, .22)'), orb('40% 40%', '100% 100%', 'rgba(196, 154, 55, .12)'), 'repeating-linear-gradient(115deg, rgba(232, 196, 106, .04) 0 1px, transparent 1px 22px)', '#070605'),
    },
  },
  {
    id: 'okyanus', name: 'Okyanus', desc: 'Derinden gelen mavi ışık, camgöbeği vurgu',
    vars: {
      bg: '#04090b', panel: 'rgba(8, 20, 24, .58)', raised: '#0f2025', hover: '#152b31', line: '#203d45', track: '#274c56',
      text: '#e6f8fa', muted: '#93b8be', dim: '#5f848b', accent: '#6fe6ef', onAccent: '#02161a', grad: 'linear-gradient(135deg, #7deaf2, #3a9bf0)', head: 'linear-gradient(120deg, #e9fdff, #6fe6ef)',
      ink: '205, 240, 245', glow: '95, 224, 234', k: 1.3, r: 16, rc: 10, rb: 999, blur: 22, grain: 0.05,
      font: JAKARTA, fontHead: JAKARTA,
      ambient: layers(orb('75% 58%', '50% 118%', 'rgba(58, 155, 240, .4)'), orb('45% 45%', '0% 0%', 'rgba(95, 224, 234, .18)'), orb('40% 40%', '100% 30%', 'rgba(40, 110, 200, .16)'), 'linear-gradient(180deg, #04090b, #03151b)'),
    },
  },
  {
    id: 'terminal', name: 'Terminal', desc: 'Fosfor yeşili, tarama çizgileri, daktilo yazı tipi',
    vars: {
      bg: '#000000', panel: 'rgba(3, 9, 5, .78)', raised: '#0a130b', hover: '#0f1c11', line: '#18331b', track: '#1d3d22',
      text: '#b8ffcb', muted: '#62c47e', dim: '#3d8250', accent: '#39ff88', onAccent: '#001a09', grad: '#39ff88', head: '#39ff88',
      ink: '90, 255, 150', glow: '57, 255, 136', k: 1.8, r: 3, rc: 2, rb: 2, blur: 0, grain: 0,
      font: MONO, fontHead: MONO,
      ambient: layers('repeating-linear-gradient(0deg, rgba(57, 255, 136, .05) 0 1px, transparent 1px 3px)', orb('70% 70%', '50% 50%', 'rgba(57, 255, 136, .1)'), '#000000'),
    },
  },
  {
    id: 'kagit', name: 'Kâğıt', desc: 'Açık krem kâğıt dokusu, serifli yazı, kiremit vurgu',
    light: true,
    vars: {
      bg: '#ece5d8', panel: 'rgba(252, 248, 240, .72)', raised: '#fffdf8', hover: '#efe6d7', line: '#d8cdbb', track: '#d0c4b0',
      text: '#2a2420', muted: '#6f655b', dim: '#978b7e', accent: '#b5482a', onAccent: '#fff8f2', grad: 'linear-gradient(135deg, #c8573a, #a33b22)', head: '#2a2420',
      ink: '60, 40, 20', glow: '181, 72, 42', k: 0.35, r: 8, rc: 6, rb: 6, blur: 14, grain: 0.22,
      font: LORA, fontHead: LORA,
      ambient: layers(orb('55% 50%', '6% -4%', 'rgba(181, 72, 42, .1)'), orb('60% 60%', '100% 104%', 'rgba(120, 90, 50, .14)'), 'linear-gradient(180deg, #f1eadc, #e6ddcd)'),
    },
  },
  {
    id: 'kar', name: 'Kar', desc: 'Açık buzlu cam, serin beyaz, mavi vurgu',
    light: true,
    vars: {
      bg: '#e7ecf3', panel: 'rgba(255, 255, 255, .58)', raised: '#ffffff', hover: '#e9eef6', line: '#d2dae6', track: '#c9d3e0',
      text: '#17202b', muted: '#5b6878', dim: '#8793a3', accent: '#2563eb', onAccent: '#ffffff', grad: 'linear-gradient(135deg, #3b82f6, #6366f1)', head: '#17202b',
      ink: '20, 40, 70', glow: '37, 99, 235', k: 0.5, r: 18, rc: 12, rb: 999, blur: 24, grain: 0.1,
      font: JAKARTA, fontHead: JAKARTA,
      ambient: layers(orb('55% 50%', '0% 0%', 'rgba(59, 130, 246, .22)'), orb('55% 55%', '100% 100%', 'rgba(99, 102, 241, .2)'), orb('40% 40%', '80% 10%', 'rgba(56, 189, 248, .16)'), 'linear-gradient(180deg, #eef2f8, #e2e8f1)'),
    },
  },
];

const CSS_NAMES = {
  bg: '--bg', panel: '--panel', raised: '--raised', hover: '--hover', line: '--line', track: '--track',
  text: '--text', muted: '--muted', dim: '--dim', accent: '--accent', onAccent: '--on-accent', grad: '--grad',
  ink: '--ink', glow: '--glow-rgb', k: '--glow-k', font: '--font', fontHead: '--font-head',
  ambient: '--ambient', grain: '--grain',
};
const PX_NAMES = { r: '--r', rc: '--rc', rb: '--rb', blur: '--blur' };

export const themeById = id => THEMES.find(t => t.id === id) || THEMES[0];
export const currentTheme = () => themeById(state.settings.theme);

export function applyTheme(id) {
  const theme = themeById(id);
  const root = document.documentElement;
  for (const [key, name] of Object.entries(CSS_NAMES)) root.style.setProperty(name, String(theme.vars[key]));
  for (const [key, name] of Object.entries(PX_NAMES)) root.style.setProperty(name, theme.vars[key] + 'px');
  root.style.colorScheme = theme.light ? 'light' : 'dark';
  root.dataset.theme = theme.id;
  if (theme.light) root.dataset.light = ''; else delete root.dataset.light;
  try { localStorage.setItem('rai-theme', theme.id); } catch { /* depolama kapalıysa yalnızca açılış geçişi yavaşlar */ }
  // Pencere çerçevesi (başlık çubuğu düğmeleri) tema rengine uysun.
  window.rai?.setChrome?.({ bg: theme.vars.bg, symbol: theme.vars.text });
  return theme;
}

// Ayarlar dosyası okunmadan önce son temayı hemen uygular (açılışta renk sıçraması olmasın).
export function applyCachedTheme() {
  let id = null;
  try { id = localStorage.getItem('rai-theme'); } catch { /* yok say */ }
  if (id) applyTheme(id);
}

// Seçicideki kart: paketin kendi renkleri, arka planı ve yazı tipiyle çizilmiş küçük uygulama maketi.
function preview(theme, selected) {
  const v = theme.vars;
  const style = [
    `--t-ambient:${v.ambient}`, `--t-panel:${v.panel}`, `--t-raised:${v.raised}`, `--t-line:${v.line}`,
    `--t-text:${v.text}`, `--t-muted:${v.muted}`, `--t-accent:${v.accent}`, `--t-grad:${v.grad}`, `--t-head:${v.head}`,
    `--t-glow:${v.glow}`, `--t-r:${Math.min(v.r, 12)}px`, `--t-rc:${Math.min(v.rc, 6)}px`, `--t-rb:${Math.min(v.rb, 9)}px`,
    `--t-font-head:${v.fontHead}`,
  ].join(';');
  return h('button', { class: 'theme-card' + (selected ? ' active' : ''), type: 'button', style, dataset: { theme: theme.id }, 'aria-pressed': String(selected) },
    h('span', { class: 'theme-prev', 'aria-hidden': 'true' },
      h('span', { class: 'tp-side' }, h('i'), h('i'), h('i')),
      h('span', { class: 'tp-main' },
        h('b', {}, 'Aa'),
        h('span', { class: 'tp-row' }, h('i', { class: 'tp-cover' }), h('span', { class: 'tp-lines' }, h('i'), h('i'))),
        h('span', { class: 'tp-bar' }, h('i', { class: 'tp-play' }), h('i', { class: 'tp-track' })))),
    h('span', { class: 'theme-name' }, theme.name),
    h('span', { class: 'theme-desc' }, theme.desc));
}

// Tasarım kartları ızgarası: karta tıklanınca paket hemen uygulanır ve kaydedilir.
export function themeGrid(onPick = null) {
  const grid = h('div', { class: 'theme-grid' });
  const paint = () => grid.replaceChildren(...THEMES.map(t => {
    const card = preview(t, t.id === currentTheme().id && !!state.settings.theme);
    card.addEventListener('click', () => {
      state.settings.theme = t.id;
      saveState();
      applyTheme(t.id);
      paint();
      onPick?.(t);
    });
    return card;
  }));
  paint();
  return grid;
}

// İlk açılış karşılaması: tasarım seçici pencere olarak açılır.
export function openThemePicker({ first = false, onPick = null } = {}) {
  modal({
    title: first ? 'Rai Music’e hoş geldin: tasarımını seç' : 'Tasarım paketi',
    wide: true,
    onClose: () => {
      // Hiçbiri seçilmeden kapatılırsa görünen tasarım kalır ve bir daha sorulmaz.
      if (!state.settings.theme) { state.settings.theme = currentTheme().id; saveState(); }
      if (first) toast(`“${currentTheme().name}” seçildi. Ayarlar’dan değiştirebilirsin.`);
    },
    body: [
      h('p', {}, first
        ? 'Bir karta tıkla, uygulama hemen o tasarıma bürünür. Beğendiğinde “Devam”a bas; sonradan Ayarlar’dan değiştirebilirsin.'
        : 'Bir karta tıkla, tasarım hemen uygulanır.'),
      themeGrid(onPick),
    ],
    actions: [{ label: first ? 'Devam' : 'Kapat', primary: true }],
  });
}
