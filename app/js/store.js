// Kalıcı durum. Electron'da kullanıcı veri klasöründeki dosyaya (IPC ile),
// tarayıcı önizlemesinde localStorage'a yazılır.
const KEY = 'rai-music-state-v1';
const bridge = window.rai || null;

const defaults = () => ({
  settings: { apiKey: '', region: 'TR', volume: 80, showVideo: false, autoplay: true, background: true },
  liked: [],       // beğenilen şarkılar
  playlists: [],   // { id, name, tracks, created, pinned }
  artists: [],     // takip edilen sanatçılar: { id, name, thumb }
  recent: [],      // son çalınanlar
  searches: [],    // son aramalar
  stats: {},       // şarkı başına: { [şarkıKimliği]: { n: çalma sayısı, s: dinlenen saniye, track } }
  listen: {},      // gün başına dinleme süresi: { 'YYYY-AA-GG': saniye }
  blocked: [],     // radyoda ve otomatik çalmada önerilmeyecek şarkı kimlikleri
  cache: {},       // API yanıt önbelleği
});

export const state = defaults();

export async function loadState() {
  let raw = null;
  try { raw = bridge ? await bridge.loadState() : localStorage.getItem(KEY); } catch { /* ilk açılış */ }
  if (raw) {
    try {
      const saved = JSON.parse(raw);
      const base = defaults();
      for (const key of Object.keys(base)) {
        if (key === 'settings') Object.assign(state.settings, saved.settings || {});
        else if (saved[key] && typeof saved[key] === 'object' && Array.isArray(saved[key]) === Array.isArray(base[key])) state[key] = saved[key];
      }
    } catch { /* bozuk dosya: varsayılanlarla devam */ }
  }
  // API anahtarı durum dosyasında tutulmaz; işletim sisteminin şifreli deposundan gelir.
  if (bridge) {
    try { state.settings.apiKey = (await bridge.getKey()) || ''; } catch { state.settings.apiKey = ''; }
  }
}

function write() {
  const data = bridge ? { ...state, settings: { ...state.settings, apiKey: '' } } : state;
  const raw = JSON.stringify(data);
  try {
    if (bridge) bridge.saveState(raw);
    else localStorage.setItem(KEY, raw);
  } catch { /* disk dolu vb. */ }
}

let timer = 0;
export function saveState() {
  clearTimeout(timer);
  timer = setTimeout(write, 250);
}

export async function setApiKey(key) {
  state.settings.apiKey = key;
  if (bridge) await bridge.setKey(key);
  saveState();
}

window.addEventListener('pagehide', () => { clearTimeout(timer); write(); });
