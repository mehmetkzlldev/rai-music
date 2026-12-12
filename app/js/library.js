// Kitaplık işlemleri: beğeniler, çalma listeleri, takip edilen sanatçılar, istatistikler.
import { state, saveState } from './store.js';

const listeners = new Set();
export function onLibrary(fn) { listeners.add(fn); }
function changed(what) {
  saveState();
  for (const fn of listeners) fn(what);
}

export const bare = t => ({
  id: t.id, title: t.title, channel: t.channel, channelId: t.channelId || null,
  thumb: t.thumb, duration: t.duration ?? null,
});

/* Beğeniler */
export const isLiked = id => state.liked.some(t => t.id === id);

export function toggleLike(track) {
  if (!track) return;
  if (isLiked(track.id)) state.liked = state.liked.filter(t => t.id !== track.id);
  else state.liked.unshift(bare(track));
  changed('liked');
}

/* Çalma listeleri */
export const findPlaylist = id => state.playlists.find(p => p.id === id);

export function createPlaylist(name, tracks = []) {
  const seen = new Set();
  const playlist = {
    id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name,
    tracks: tracks.map(bare).filter(t => !seen.has(t.id) && seen.add(t.id)),
    created: Date.now(),
    pinned: false,
  };
  state.playlists.unshift(playlist);
  changed('playlists');
  return playlist;
}

export function renamePlaylist(id, name) {
  const playlist = findPlaylist(id);
  if (!playlist) return;
  playlist.name = name;
  changed('playlists');
}

export function deletePlaylist(id) {
  state.playlists = state.playlists.filter(p => p.id !== id);
  changed('playlists');
}

export function togglePin(id) {
  const playlist = findPlaylist(id);
  if (!playlist) return;
  playlist.pinned = !playlist.pinned;
  changed('playlists');
}

// 'added' | 'duplicate' | null
export function addToPlaylist(id, track) {
  const playlist = findPlaylist(id);
  if (!playlist) return null;
  if (playlist.tracks.some(t => t.id === track.id)) return 'duplicate';
  playlist.tracks.push(bare(track));
  changed('playlists');
  return 'added';
}

export function removeFromPlaylist(id, trackId) {
  const playlist = findPlaylist(id);
  if (!playlist) return;
  playlist.tracks = playlist.tracks.filter(t => t.id !== trackId);
  changed('playlists');
}

export function moveInPlaylist(id, from, to) {
  const playlist = findPlaylist(id);
  if (!playlist || from === to || from < 0 || from >= playlist.tracks.length) return;
  const [track] = playlist.tracks.splice(from, 1);
  playlist.tracks.splice(Math.max(0, Math.min(to, playlist.tracks.length)), 0, track);
  changed('playlists');
}

/* Sanatçılar */
export const isFollowing = id => state.artists.some(a => a.id === id);

export function toggleFollow(artist) {
  if (isFollowing(artist.id)) state.artists = state.artists.filter(a => a.id !== artist.id);
  else state.artists.unshift({ id: artist.id, name: artist.name, thumb: artist.thumb || '' });
  changed('artists');
}

/* Son aramalar */
export function addSearch(query) {
  const key = query.toLocaleLowerCase('tr');
  state.searches = [query, ...state.searches.filter(q => q.toLocaleLowerCase('tr') !== key)].slice(0, 10);
  saveState();
}

export function clearSearches() {
  state.searches = [];
  saveState();
}

/* Yedek: beğeniler, çalma listeleri, takip edilenler ve ses ayarları (API anahtarı ve önbellek hariç) */
export function exportLibrary() {
  return {
    app: 'rai-music',
    version: 1,
    exported: new Date().toISOString(),
    liked: state.liked,
    playlists: state.playlists,
    artists: state.artists,
    audio: state.settings.audio || null,
  };
}

// Yedekteki kayıtları doğrular; bozuk ya da tanınmayan alanlar atılır.
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
function cleanTrack(t) {
  if (!t || typeof t !== 'object' || !/^[\w-]{11}$/.test(t.id)) return null;
  return {
    id: t.id,
    title: text(t.title, 300) || 'Adsız',
    channel: text(t.channel, 200),
    channelId: /^[\w-]{10,40}$/.test(t.channelId || '') ? t.channelId : null,
    thumb: `https://i.ytimg.com/vi/${t.id}/mqdefault.jpg`,
    duration: Number.isFinite(t.duration) && t.duration > 0 ? Math.floor(t.duration) : null,
  };
}
const cleanTracks = list => (Array.isArray(list) ? list.map(cleanTrack).filter(Boolean) : []);

// Yedeği mevcut kitaplıkla birleştirir (var olanı silmez). Eklenen kayıt sayılarını döndürür.
export function importLibrary(data) {
  if (!data || typeof data !== 'object' || data.app !== 'rai-music') throw new Error('Bu dosya bir Rai Music yedeği değil.');
  const added = { liked: 0, playlists: 0, artists: 0 };

  for (const track of cleanTracks(data.liked).reverse()) {
    if (!isLiked(track.id)) { state.liked.unshift(track); added.liked++; }
  }
  for (const p of Array.isArray(data.playlists) ? data.playlists : []) {
    if (!p || typeof p !== 'object' || !/^p[a-z0-9]{4,24}$/.test(p.id || '') || findPlaylist(p.id)) continue;
    state.playlists.push({
      id: p.id,
      name: text(p.name, 80) || 'Çalma listesi',
      tracks: cleanTracks(p.tracks),
      created: Number.isFinite(p.created) ? p.created : Date.now(),
      pinned: !!p.pinned,
    });
    added.playlists++;
  }
  for (const a of Array.isArray(data.artists) ? data.artists : []) {
    if (!a || typeof a !== 'object' || !/^[\w-]{10,40}$/.test(a.id || '') || isFollowing(a.id)) continue;
    const thumb = /^https:\/\/[\w.-]+\.(ggpht|googleusercontent)\.com\//.test(a.thumb || '') ? a.thumb : '';
    state.artists.push({ id: a.id, name: text(a.name, 200) || 'Sanatçı', thumb });
    added.artists++;
  }
  if (data.audio && typeof data.audio === 'object') {
    const a = data.audio;
    const num = (v, lo, hi, fallback) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback);
    const bands = list => (Array.isArray(list) && list.length === 10 ? list.map(v => num(v, -12, 12, 0)) : null);
    state.settings.audio = {
      enabled: !!a.enabled,
      preset: text(a.preset, 20) || 'custom',
      bands: bands(a.bands) || undefined,
      preamp: num(a.preamp, -12, 12, 0),
      autoPreamp: a.autoPreamp !== false,
      env: text(a.env, 20) || 'none',
      crossfeed: num(a.crossfeed, 0, 100, 0),
      width: num(a.width, 0, 200, 100),
      balance: num(a.balance, -100, 100, 0),
      mono: !!a.mono,
      level: text(a.level, 20) || 'off',
      fx: text(a.fx, 20) || 'none',
      rate: num(a.rate, 50, 150, 100),
      pitchLock: a.pitchLock !== false,
      reverb: num(a.reverb, 0, 100, 0),
      eightD: !!a.eightD,
      karaoke: !!a.karaoke,
      custom: (Array.isArray(a.custom) ? a.custom : []).slice(0, 12)
        .filter(c => c && bands(c.bands))
        .map(c => ({ name: text(c.name, 30) || 'Ön ayar', bands: bands(c.bands) })),
    };
  }
  changed('liked');
  changed('playlists');
  return added;
}

/* Önerilmeyecek şarkılar (radyo ve otomatik çalma bunları atlar) */
export const isBlocked = id => state.blocked.includes(id);

export function toggleBlock(id) {
  state.blocked = isBlocked(id) ? state.blocked.filter(x => x !== id) : [id, ...state.blocked].slice(0, 500);
  saveState();
}

/* Dinleme süresi ve istatistikler */
export const dayKey = (date = new Date()) => date.toLocaleDateString('sv'); // yerel 'YYYY-AA-GG'

// Kaydetmeyi çağıran üstlenir (oynatıcı birkaç saniyede bir toplu yazar).
export function addListen(seconds, track) {
  const day = dayKey();
  state.listen[day] = (state.listen[day] || 0) + seconds;
  const stat = state.stats[track.id];
  if (stat) stat.s = (stat.s || 0) + seconds;
  const days = Object.keys(state.listen);
  if (days.length > 400) days.sort().slice(0, days.length - 400).forEach(d => delete state.listen[d]);
}

export function listenSince(days) {
  let total = 0;
  for (let i = 0; i < days; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    total += state.listen[dayKey(d)] || 0;
  }
  return total;
}

export const listenTotal = () => Object.values(state.listen).reduce((sum, s) => sum + s, 0);

// En çok dinlenen şarkılar: süreye, eşitse çalma sayısına göre. [{ track, n, s }]
export function topTracks(limit) {
  return Object.values(state.stats)
    .filter(s => s.track)
    .sort((a, b) => (b.s || 0) - (a.s || 0) || b.n - a.n)
    .slice(0, limit)
    .map(s => ({ track: s.track, n: s.n, s: s.s || 0 }));
}

// En çok dinlenen sanatçılar. [{ name, channelId, n, s }]
export function topArtists(limit) {
  const byArtist = new Map();
  for (const stat of Object.values(state.stats)) {
    if (!stat.track || !stat.track.channel) continue;
    const key = stat.track.channelId || stat.track.channel;
    const entry = byArtist.get(key) || { name: stat.track.channel, channelId: stat.track.channelId || null, n: 0, s: 0 };
    entry.n += stat.n;
    entry.s += stat.s || 0;
    byArtist.set(key, entry);
  }
  return [...byArtist.values()].sort((a, b) => b.s - a.s || b.n - a.n).slice(0, limit);
}

/* Çalma sayıları */
export function countPlay(track) {
  const stat = state.stats[track.id] || { n: 0, track: null };
  stat.n++;
  stat.track = bare(track);
  state.stats[track.id] = stat;
  const ids = Object.keys(state.stats);
  if (ids.length > 300) {
    ids.sort((a, b) => state.stats[a].n - state.stats[b].n).slice(0, ids.length - 300).forEach(id => delete state.stats[id]);
  }
  saveState();
}

export function topPlayed(limit) {
  return Object.values(state.stats)
    .filter(s => s.n >= 2 && s.track)
    .sort((a, b) => b.n - a.n)
    .slice(0, limit)
    .map(s => s.track);
}
