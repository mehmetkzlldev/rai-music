// Ses ayarları: 10 bantlı ekolayzır, ortam profilleri, kulaklık araçları, ses düzeyi dengeleme.
// Ses işleme oynatıcı çerçevesindeki ses motorunda yapılır (bkz. preload.js); bu modül
// ayarları saklar, motora gönderir ve ayar penceresini çizer.
import { state, saveState } from './store.js';
import { h, modal, toast } from './ui.js';

export const FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const FLAT = () => FREQS.map(() => 0);

// Bant kazançları (dB): 31 · 62 · 125 · 250 · 500 · 1k · 2k · 4k · 8k · 16k
const PRESETS = {
  flat: ['Düz', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  bass: ['Bas güçlendirme', [6, 5, 4, 2, 0, 0, 0, 0, 0, 0]],
  bassCut: ['Bas azaltma', [-6, -5, -4, -2, 0, 0, 0, 0, 0, 0]],
  treble: ['Tiz güçlendirme', [0, 0, 0, 0, 0, 0, 2, 3, 5, 6]],
  vocal: ['Vokal', [-2, -2, -1, 1, 3, 4, 4, 3, 1, 0]],
  pop: ['Pop', [-1.5, -1, 0, 2, 4, 4, 2, 0, -1, -1.5]],
  rock: ['Rock', [5, 4, 3, 1, -1, -1, 1, 3, 4, 5]],
  rap: ['Rap / Hip-hop', [6, 5, 2, 3, -1, -1, 1, 0, 2, 3]],
  electronic: ['Elektronik', [5, 4, 1, 0, -2, 1, 0, 1, 4, 5]],
  arabesk: ['Arabesk / Türkçe', [3, 3, 1, 0, 2, 3, 3, 2, 1, 0]],
  acoustic: ['Akustik', [3, 3, 2, 1, 2, 2, 3, 3, 2, 1]],
  classical: ['Klasik', [4, 3, 2, 2, -1, -1, 0, 2, 3, 4]],
  jazz: ['Jazz', [3, 2, 1, 2, -1, -1, 0, 1, 2, 3]],
  lofi: ['Lo-fi', [3, 3, 2, 1, 0, -1, -2, -3, -5, -7]],
  cinema: ['Sinema', [5, 4, 2, 0, -1, 0, 2, 3, 4, 3]],
  speech: ['Konuşma / Podcast', [-6, -4, -2, 1, 3, 4, 4, 2, 0, -2]],
};

// Ortam profilleri: ekolayzırın üstüne eklenen düzeltme eğrisi + önerilen kulaklık/düzey ayarları.
const ENVS = {
  none: { label: 'Yok', bands: FLAT() },
  overEar: { label: 'Kulaklık', bands: [1, 1, 0, 0, 0, 0, 0, 1, 1, 0], crossfeed: 30, width: 100, level: 'off' },
  inEar: { label: 'Kulak içi', bands: [2, 1.5, 0, 0, 0, 0, 1, 1.5, 0, -1], crossfeed: 25, width: 100, level: 'off' },
  laptop: { label: 'Dizüstü hoparlör', bands: [-8, -4, 3, 4, 1, 0, 2, 2, 1, 0], crossfeed: 0, width: 135, level: 'light' },
  speakers: { label: 'Hoparlör', bands: [0, 1.5, 1, 0, 0, 0, 0, 0, 1, 1], crossfeed: 0, width: 100, level: 'off' },
  car: { label: 'Araba', bands: [2, 4, 3, 0, 0, 1, 2, 2, 3, 2], crossfeed: 0, width: 100, level: 'strong' },
  night: { label: 'Gece (sessiz)', bands: [5, 5, 3, 1, 0, 0, 0, 1, 2, 3], crossfeed: 0, width: 100, level: 'night' },
  noisy: { label: 'Gürültülü ortam', bands: [2, 2, 1, 0, 1, 3, 3, 3, 2, 0], crossfeed: 0, width: 100, level: 'strong' },
};

// Ses düzeyi dengeleme (dinamik sıkıştırma): sessiz ve gür bölümleri yaklaştırır.
const LEVELS = {
  off: { label: 'Kapalı', comp: null },
  light: { label: 'Hafif', comp: { threshold: -20, knee: 14, ratio: 2.5, attack: 0.012, release: 0.3, makeup: 3 } },
  strong: { label: 'Güçlü (gürültülü ortam)', comp: { threshold: -30, knee: 12, ratio: 5, attack: 0.008, release: 0.25, makeup: 8 } },
  night: { label: 'Gece (ani yükselme yok)', comp: { threshold: -36, knee: 8, ratio: 9, attack: 0.005, release: 0.2, makeup: 9 } },
};

// Efektler: tek dokunuşla hız, ton, yankı ve sahne birleşimleri.
const EFFECTS = {
  none: { label: 'Yok', rate: 100, pitchLock: true, reverb: 0, eightD: false, karaoke: false },
  slowed: { label: 'Slowed + Reverb', rate: 85, pitchLock: false, reverb: 45, eightD: false, karaoke: false },
  spedUp: { label: 'Sped up', rate: 120, pitchLock: false, reverb: 0, eightD: false, karaoke: false },
  eightD: { label: '8D ses', rate: 100, pitchLock: true, reverb: 25, eightD: true, karaoke: false },
  karaoke: { label: 'Karaoke', rate: 100, pitchLock: true, reverb: 0, eightD: false, karaoke: true },
};

const DEFAULTS = () => ({
  enabled: false, preset: 'flat', bands: FLAT(), preamp: 0, autoPreamp: true,
  env: 'none', crossfeed: 0, width: 100, balance: 0, mono: false, level: 'off', custom: [],
  fx: 'none', rate: 100, pitchLock: true, reverb: 0, eightD: false, karaoke: false,
});

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const freqLabel = f => (f >= 1000 ? `${f / 1000}k` : String(f));
const dbLabel = v => `${v > 0 ? '+' : ''}${(Math.round(v * 10) / 10).toString().replace('.', ',')}`;

// Kayıtlı ayarları bir kez eksiksiz hâle getirir; sonra hep aynı nesneyi döndürür.
let current = null;
function audio() {
  if (current && state.settings.audio === current) return current;
  const saved = state.settings.audio && typeof state.settings.audio === 'object' ? state.settings.audio : {};
  current = { ...DEFAULTS(), ...saved };
  if (!Array.isArray(current.bands) || current.bands.length !== FREQS.length) current.bands = FLAT();
  if (!Array.isArray(current.custom)) current.custom = [];
  state.settings.audio = current;
  return current;
}

export const audioEnabled = () => !!audio().enabled;

// Motora gönderilen son değerler.
function effective(spectrum) {
  const a = audio();
  const env = ENVS[a.env] || ENVS.none;
  const bands = a.bands.map((v, i) => clamp(v + env.bands[i], -15, 15));
  // Otomatik ön kazanç: en büyük yükseltme kadar geri çekerek kırpılmayı önler.
  const preamp = a.preamp - (a.autoPreamp ? Math.max(0, ...bands) * 0.8 : 0);
  return {
    enabled: a.enabled, bands, preamp,
    crossfeed: clamp(a.crossfeed, 0, 100) / 100,
    width: clamp(a.width, 0, 200) / 100,
    balance: clamp(a.balance, -100, 100) / 100,
    mono: a.mono,
    comp: (LEVELS[a.level] || LEVELS.off).comp,
    rate: clamp(Number(a.rate) || 100, 50, 150) / 100,
    pitchLock: a.pitchLock !== false,
    reverb: clamp(Number(a.reverb) || 0, 0, 100) / 100,
    eightD: !!a.eightD,
    karaoke: !!a.karaoke,
    spectrum: !!spectrum,
  };
}

// Çalma çubuğundaki göstergeler için: etkin efektin kısa adı (yoksa boş).
export function effectLabel() {
  const a = audio();
  if (!a.enabled) return '';
  if (a.fx !== 'none' && EFFECTS[a.fx]) return EFFECTS[a.fx].label;
  return a.rate !== 100 ? `%${a.rate} hız` : '';
}

/* ---------- Motorla haberleşme ---------- */

const ORIGIN = 'https://www.youtube.com';
let engineActive = false;
let engineError = '';
let panelOpen = false;
let onSpectrum = null;
let onEngine = null;
let onChange = null;

const playerFrame = () => { const el = document.getElementById('yt-player'); return el && el.tagName === 'IFRAME' ? el : null; };

export function pushAudio() {
  playerFrame()?.contentWindow?.postMessage({ rai: 'audio-config', config: effective(panelOpen) }, ORIGIN);
}

export function initAudio(changed) {
  onChange = changed;
  window.addEventListener('message', e => {
    const frame = playerFrame();
    if (!frame || e.source !== frame.contentWindow || e.origin !== ORIGIN) return;
    const d = e.data;
    if (!d || typeof d !== 'object' || d.rai !== 'audio') return;
    if (d.type === 'ready') pushAudio();
    else if (d.type === 'state') { engineActive = !!d.active; engineError = d.error ? String(d.error).slice(0, 160) : ''; onEngine?.(); }
    else if (d.type === 'spectrum' && Array.isArray(d.bars)) onSpectrum?.(d.bars);
  });
}

function commit() {
  saveState();
  pushAudio();
  onChange?.();
}

/* ---------- Ayar penceresi ---------- */

const setFill = (input, ratio) => input.style.setProperty('--p', clamp(ratio * 100, 0, 100) + '%');

function slider({ label, min, max, step = 1, value, format, hint, onInput }) {
  const out = h('output', {}, format(value));
  const input = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': label });
  const paint = () => { setFill(input, (Number(input.value) - min) / (max - min)); out.textContent = format(Number(input.value)); };
  input.addEventListener('input', () => { onInput(Number(input.value)); paint(); });
  paint();
  return { row: h('label', { class: 'audio-row' }, h('span', {}, label, hint ? h('small', {}, hint) : null), input, out), input, paint };
}

export function openAudioPanel() {
  const a = audio();
  const native = !!window.rai;
  const touch = () => { a.enabled = true; power.checked = true; commit(); paintStatus(); };

  // Durum
  const power = h('input', { type: 'checkbox', checked: a.enabled });
  const status = h('small', {});
  const paintStatus = () => {
    status.textContent = !native ? 'Ses işleme yalnızca masaüstü uygulamasında çalışır.'
      : !a.enabled ? 'Kapalı: ses olduğu gibi çalar.'
      : engineError ? `Başlatılamadı: ${engineError}`
      : engineActive ? 'Etkin: ses bu ayarlarla işleniyor.'
      : 'Bir şarkı çalınca etkinleşir.';
  };
  power.addEventListener('change', () => { a.enabled = power.checked; commit(); paintStatus(); });

  // Ekolayzır
  const canvas = h('canvas', { class: 'spectrum', width: '720', height: '200', 'aria-hidden': 'true' });
  const bandInputs = [];
  const bandOutputs = [];
  const bands = h('div', { class: 'eq-bands' }, FREQS.map((f, i) => {
    const input = h('input', { type: 'range', class: 'eq-slider', min: '-12', max: '12', step: '0.5', value: String(a.bands[i]), 'aria-label': `${freqLabel(f)} Hz, desibel` });
    const out = h('output', {}, dbLabel(a.bands[i]));
    input.addEventListener('input', () => {
      a.bands[i] = Number(input.value);
      a.preset = 'custom';
      out.textContent = dbLabel(a.bands[i]);
      paintPreset();
      touch();
    });
    bandInputs.push(input);
    bandOutputs.push(out);
    return h('div', { class: 'eq-band' }, out, h('div', { class: 'eq-rail' }, input), h('span', { class: 'eq-freq' }, freqLabel(f)));
  }));
  const paintBands = () => bandInputs.forEach((input, i) => { input.value = String(a.bands[i]); bandOutputs[i].textContent = dbLabel(a.bands[i]); });

  const preset = h('select', { class: 'field slim', 'aria-label': 'Ön ayar' });
  const removeBtn = h('button', { class: 'btn small', type: 'button' }, 'Sil');
  const paintPreset = () => {
    preset.replaceChildren(
      a.preset === 'custom' ? h('option', { value: 'custom', selected: true }, 'Özel') : null,
      h('optgroup', { label: 'Hazır' }, Object.entries(PRESETS).map(([id, [name]]) => h('option', { value: id, selected: id === a.preset }, name))),
      a.custom.length ? h('optgroup', { label: 'Kayıtlı' }, a.custom.map((c, i) => h('option', { value: 'u' + i, selected: 'u' + i === a.preset }, c.name))) : null,
    );
    removeBtn.hidden = !/^u\d+$/.test(a.preset);
  };
  preset.addEventListener('change', () => {
    const id = preset.value;
    const source = PRESETS[id] ? PRESETS[id][1] : a.custom[Number(id.slice(1))]?.bands;
    if (!source) return;
    a.preset = id;
    a.bands = source.slice();
    paintBands();
    paintPreset();
    touch();
  });
  removeBtn.addEventListener('click', () => {
    a.custom.splice(Number(a.preset.slice(1)), 1);
    a.preset = 'custom';
    paintPreset();
    commit();
  });

  const saveName = h('input', { class: 'field slim', type: 'text', maxlength: '30', placeholder: 'Ön ayar adı', 'aria-label': 'Yeni ön ayar adı' });
  const saveBtn = h('button', { class: 'btn small', type: 'button', onclick: () => {
    const name = saveName.value.trim();
    if (!name) { saveName.focus(); return; }
    a.custom.push({ name, bands: a.bands.slice() });
    if (a.custom.length > 12) a.custom.shift();
    a.preset = 'u' + (a.custom.length - 1);
    saveName.value = '';
    paintPreset();
    commit();
    toast(`“${name}” kaydedildi`);
  } }, 'Kaydet');

  const preamp = slider({
    label: 'Ön kazanç', min: -12, max: 12, step: 0.5, value: a.preamp, format: v => `${dbLabel(v)} dB`,
    onInput: v => { a.preamp = v; touch(); },
  });
  const autoPre = h('input', { type: 'checkbox', checked: a.autoPreamp });
  autoPre.addEventListener('change', () => { a.autoPreamp = autoPre.checked; touch(); });

  // Ortam
  const envChips = h('div', { class: 'chips' });
  const paintEnv = () => envChips.replaceChildren(...Object.entries(ENVS).map(([id, env]) => h('button', {
    class: 'chip small' + (id === a.env ? ' active' : ''), type: 'button', 'aria-pressed': String(id === a.env),
    onclick: () => {
      a.env = id;
      if (env.crossfeed != null) { a.crossfeed = env.crossfeed; a.width = env.width; a.level = env.level; a.mono = false; }
      paintEnv();
      paintGear();
      touch();
    },
  }, env.label)));

  // Efektler
  const fxChips = h('div', { class: 'chips' });
  const rate = slider({
    label: 'Hız', min: 50, max: 150, step: 5, value: a.rate, format: v => `%${v}`,
    onInput: v => { a.rate = v; a.fx = 'none'; paintFx(); touch(); },
  });
  const reverb = slider({
    label: 'Yankı', min: 0, max: 100, step: 5, value: a.reverb, format: v => `%${v}`,
    onInput: v => { a.reverb = v; a.fx = 'none'; paintFx(); touch(); },
  });
  const pitchLock = h('input', { type: 'checkbox', checked: a.pitchLock });
  pitchLock.addEventListener('change', () => { a.pitchLock = pitchLock.checked; touch(); });
  const paintFx = () => fxChips.replaceChildren(...Object.entries(EFFECTS).map(([id, fx]) => h('button', {
    class: 'chip small' + (id === a.fx ? ' active' : ''), type: 'button', 'aria-pressed': String(id === a.fx),
    onclick: () => {
      Object.assign(a, { fx: id, rate: fx.rate, pitchLock: fx.pitchLock, reverb: fx.reverb, eightD: fx.eightD, karaoke: fx.karaoke });
      paintFx();
      paintFxControls();
      touch();
    },
  }, fx.label)));
  const paintFxControls = () => {
    rate.input.value = String(a.rate); rate.paint();
    reverb.input.value = String(a.reverb); reverb.paint();
    pitchLock.checked = a.pitchLock;
  };

  // Kulaklık ve sahne
  const crossfeed = slider({
    label: 'Crossfeed', hint: 'Kulaklıkta hoparlör hissi; uzun dinlemede yormaz.', min: 0, max: 100, value: a.crossfeed, format: v => `%${v}`,
    onInput: v => { a.crossfeed = v; touch(); },
  });
  const width = slider({
    label: 'Stereo genişliği', hint: '%100 özgün; altı dar, üstü geniş.', min: 0, max: 200, step: 5, value: a.width, format: v => `%${v}`,
    onInput: v => { a.width = v; touch(); },
  });
  const balance = slider({
    label: 'Sol / sağ dengesi', min: -100, max: 100, step: 5, value: a.balance, format: v => (v === 0 ? 'Orta' : v < 0 ? `Sol ${-v}` : `Sağ ${v}`),
    onInput: v => { a.balance = v; touch(); },
  });
  const mono = h('input', { type: 'checkbox', checked: a.mono });
  mono.addEventListener('change', () => { a.mono = mono.checked; touch(); });
  const level = h('select', { class: 'field slim', 'aria-label': 'Ses düzeyi dengeleme' });
  level.addEventListener('change', () => { a.level = level.value; touch(); });
  const paintGear = () => {
    crossfeed.input.value = String(a.crossfeed); crossfeed.paint();
    width.input.value = String(a.width); width.paint();
    balance.input.value = String(a.balance); balance.paint();
    mono.checked = a.mono;
    level.replaceChildren(...Object.entries(LEVELS).map(([id, l]) => h('option', { value: id, selected: id === a.level }, l.label)));
  };

  // Canlı spektrum
  const g = canvas.getContext('2d');
  const glowRgb = getComputedStyle(document.documentElement).getPropertyValue('--glow-rgb').trim() || '255, 255, 255'; // tema ışık rengi
  onSpectrum = bars => {
    const { width: w, height: ht } = canvas;
    g.clearRect(0, 0, w, ht);
    const step = w / bars.length;
    g.fillStyle = `rgba(${glowRgb}, .36)`;
    g.shadowColor = `rgba(${glowRgb}, .5)`;
    g.shadowBlur = 10;
    bars.forEach((v, i) => {
      const bar = (v / 255) * (ht - 8);
      if (bar > 1) g.fillRect(i * step + step * 0.2, ht - bar, step * 0.6, bar);
    });
  };
  onEngine = paintStatus;
  panelOpen = true;

  paintPreset();
  paintEnv();
  paintFx();
  paintGear();
  paintStatus();

  modal({
    title: 'Ses ayarları',
    wide: true,
    onClose: () => { panelOpen = false; onSpectrum = null; onEngine = null; pushAudio(); },
    body: [
      h('label', { class: 'check' }, power, h('span', {}, 'Ses işleme', status)),

      h('section', { class: 'audio-sec' },
        h('div', { class: 'audio-head' }, h('h3', {}, 'Ekolayzır'), h('div', { class: 'spacer' }), preset, removeBtn),
        h('div', { class: 'eq-box' }, canvas, bands),
        preamp.row,
        h('label', { class: 'check' }, autoPre, h('span', {}, 'Otomatik ön kazanç', h('small', {}, 'Yükseltilen bantlar kadar sesi geri çekerek bozulmayı (kırpılmayı) önler.'))),
        h('div', { class: 'audio-head' }, saveName, saveBtn)),

      h('section', { class: 'audio-sec' },
        h('h3', {}, 'Ortam'),
        h('p', { class: 'note' }, 'Dinlediğin yere göre düzeltme eğrisi, sahne ve ses düzeyi ayarı uygular; ekolayzırın üstüne eklenir.'),
        envChips),

      h('section', { class: 'audio-sec' },
        h('h3', {}, 'Efektler'),
        fxChips,
        rate.row, reverb.row,
        h('label', { class: 'check' }, pitchLock, h('span', {}, 'Ses tonunu koru', h('small', {}, 'Kapalıyken hız değişince ton da değişir: yavaşta kalın, hızlıda ince.'))),
        h('p', { class: 'note' }, 'Karaoke, ortadaki sesi (çoğunlukla vokal) bastırır; şarkıya göre baslar da azalabilir.')),

      h('section', { class: 'audio-sec' },
        h('h3', {}, 'Kulaklık ve sahne'),
        crossfeed.row, width.row, balance.row,
        h('label', { class: 'check' }, mono, h('span', {}, 'Mono', h('small', {}, 'İki kanalı birleştirir; tek kulaklıkla dinlerken.')))),

      h('section', { class: 'audio-sec' },
        h('div', { class: 'audio-head' }, h('h3', {}, 'Ses düzeyi dengeleme'), h('div', { class: 'spacer' }), level),
        h('p', { class: 'note' }, 'Sessiz ve gür bölümleri birbirine yaklaştırır. Çıkışta her zaman bir sınırlayıcı çalışır; ses patlamaz.')),
    ],
    actions: [
      { label: 'Sıfırla', run: () => {
        Object.assign(a, DEFAULTS(), { enabled: a.enabled, custom: a.custom });
        paintBands(); paintPreset(); paintEnv(); paintFx(); paintFxControls(); paintGear();
        preamp.input.value = '0'; preamp.paint();
        autoPre.checked = true;
        commit();
        toast('Ses ayarları sıfırlandı');
      } },
      { label: 'Kapat', primary: true },
    ],
  });
  pushAudio();
  if (!native) for (const el of document.querySelectorAll('.modal.wide input, .modal.wide select')) el.disabled = true;
}
