// YouTube Data API v3 (kullanıcının kendi anahtarıyla) ve anahtarsız oEmbed.
import { state, saveState } from './store.js';

const API = 'https://www.googleapis.com/youtube/v3/';
const HOUR = 36e5;

export class ApiError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export const hasKey = () => !!state.settings.apiKey;
export const thumbOf = id => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
export const coverOf = id => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
export const watchUrl = id => `https://www.youtube.com/watch?v=${id}`;
export const listUrl = id => `https://www.youtube.com/playlist?list=${id}`;

const cleanChannel = name => String(name || '').replace(/ - Topic$/, '');
// Kart boyutunda net görünsün diye büyük görsel tercih edilir.
const pickThumb = t => (t && (t.high || t.medium || t.default) || {}).url || '';

async function call(path, params, key = state.settings.apiKey) {
  if (!key) throw new ApiError('nokey', 'API anahtarı eklenmemiş.');
  const url = new URL(API + path);
  for (const [k, v] of Object.entries({ ...params, key })) url.searchParams.set(k, v);

  let res;
  try { res = await fetch(url); }
  catch { throw new ApiError('network', 'Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.'); }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;

  const reason = data?.error?.errors?.[0]?.reason || '';
  const message = data?.error?.message || '';
  if (/quota|dailyLimit|rateLimit/i.test(reason)) {
    throw new ApiError('quota', 'Bugünkü arama kotası doldu. Kota her gün sıfırlanır; bağlantı yapıştırarak dinlemeye devam edebilirsin.');
  }
  if (/keyInvalid|API key not valid/i.test(reason + ' ' + message)) {
    throw new ApiError('badkey', 'API anahtarı geçersiz. Ayarlardan kontrol et.');
  }
  if (res.status === 403) {
    throw new ApiError('forbidden', 'Anahtar reddedildi. Ayarlardaki “Anahtar nasıl alınır?” adımlarını kontrol et.');
  }
  if (res.status === 404) throw new ApiError('notfound', 'Bulunamadı.');
  throw new ApiError('api', message || `API hatası (${res.status}).`);
}

function parseDuration(iso) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  if (!m) return null;
  return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) || null;
}

const toTrack = v => ({
  id: v.id,
  title: v.snippet?.title || 'Adsız',
  channel: cleanChannel(v.snippet?.channelTitle),
  channelId: v.snippet?.channelId || null,
  thumb: thumbOf(v.id),
  duration: parseDuration(v.contentDetails?.duration),
  ...(v.statistics ? { views: Number(v.statistics.viewCount) || 0 } : {}),
  ...(v.status ? { kids: !!v.status.madeForKids } : {}),
});

function cached(key, ttl) {
  const hit = state.cache[key];
  return hit && Date.now() - hit.t < ttl ? hit.v : null;
}

function remember(key, value) {
  state.cache[key] = { t: Date.now(), v: value };
  const keys = Object.keys(state.cache);
  if (keys.length > 80) {
    keys.sort((a, b) => state.cache[a].t - state.cache[b].t)
      .slice(0, keys.length - 80)
      .forEach(k => delete state.cache[k]);
  }
  saveState();
  return value;
}

// Kimlik listesinden ayrıntılı şarkı bilgisi (sıra korunur; silinmiş/gizli videolar düşer).
async function details(ids, withStats = false, withStatus = false) {
  const byId = new Map();
  const part = 'snippet,contentDetails' + (withStats ? ',statistics' : '') + (withStatus ? ',status' : '');
  for (let i = 0; i < ids.length; i += 50) {
    const data = await call('videos', { part, id: ids.slice(i, i + 50).join(','), maxResults: 50 });
    for (const v of data.items || []) byId.set(v.id, toTrack(v));
  }
  return ids.map(id => byId.get(id)).filter(Boolean);
}

// Arama sonuçlarından "şarkı olmayan" içerik ayıklanır:
//  - çocuklara yönelik videolar (YouTube'un işareti + başlık/kanal adı),
//  - 1 dakikadan kısa klipler,
//  - 15 dakikadan uzun setler, karışıklar ve canlı yayınlar.
// Sorgunun kendisi bunları istiyorsa (ör. "çocuk şarkıları", "canlı konser", "mix") süzgeç gevşer.
const KIDS = /çocuk|cocuk|kids|children|bebek|ninni|okul öncesi|anaokul|çizgi film|nursery|tekerleme/i;
const WANTS_LONG = /(^|\s)(mix|mixtape|set|live|canlı|konser|albüm|album|full|saat|hour|radyo|radio|karışık)(\s|$)/i;

function isSong(track, { allowLong, allowKids }) {
  if (!allowKids && (track.kids || KIDS.test(`${track.title} ${track.channel}`))) return false;
  if (track.duration == null) return allowLong;          // süresiz = canlı yayın
  if (track.duration < 60) return false;
  return allowLong || track.duration <= 900;
}

// Her arama 100 kota birimi harcar (günlük ücretsiz kota 10.000); sonuçlar 24 saat önbellekte kalır.
// long: uzun karışıklara izin ver (lo-fi, çalışma müziği gibi türlerde olağan).
export async function search(query, { long = false } = {}) {
  const key = `s2:${state.settings.region}:${long ? 1 : 0}:${query.toLowerCase()}`;
  const hit = cached(key, 24 * HOUR);
  if (hit) return hit;
  const data = await call('search', {
    part: 'id', type: 'video', videoCategoryId: '10', videoEmbeddable: 'true',
    maxResults: 50, q: query, regionCode: state.settings.region,
  });
  const ids = (data.items || []).map(i => i.id?.videoId).filter(Boolean);
  const options = { allowLong: long || WANTS_LONG.test(query), allowKids: KIDS.test(query) };
  const tracks = ids.length ? (await details(ids, false, true)).filter(t => isSong(t, options)) : [];
  return remember(key, tracks);
}

// Tür karışımının çıkış şarkısı: sorguya en uygun, şarkı ölçütlerine uyan ilk video (30 gün önbellekte).
export async function seedVideo(query) {
  const key = 'seed:' + query.toLowerCase();
  const hit = cached(key, 30 * 24 * HOUR);
  if (hit) return hit;
  const data = await call('search', { part: 'id', type: 'video', videoCategoryId: '10', videoEmbeddable: 'true', maxResults: 5, q: query });
  const ids = (data.items || []).map(i => i.id?.videoId).filter(Boolean);
  const songs = ids.length ? (await details(ids, false, true)).filter(looksLikeSong) : [];
  return songs.length ? remember(key, songs[0].id) : null;
}

export const looksLikeSong = track => isSong(track, { allowLong: false, allowKids: false });
export const cacheGet = cached;
export const cachePut = remember;

export async function searchArtists(query) {
  const key = `sa:${query.toLowerCase()}`;
  const hit = cached(key, 24 * HOUR);
  if (hit) return hit;
  const data = await call('search', { part: 'snippet', type: 'channel', maxResults: 18, q: query, regionCode: state.settings.region });
  return remember(key, (data.items || []).filter(i => i.id?.channelId).map(i => ({
    id: i.id.channelId,
    name: cleanChannel(i.snippet?.title),
    thumb: pickThumb(i.snippet?.thumbnails),
  })));
}

export async function searchPlaylists(query) {
  const key = `sp:${query.toLowerCase()}`;
  const hit = cached(key, 24 * HOUR);
  if (hit) return hit;
  const data = await call('search', { part: 'snippet', type: 'playlist', maxResults: 18, q: query, regionCode: state.settings.region });
  return remember(key, (data.items || []).filter(i => i.id?.playlistId).map(i => ({
    id: i.id.playlistId,
    title: i.snippet?.title || 'Adsız liste',
    channel: cleanChannel(i.snippet?.channelTitle),
    thumb: pickThumb(i.snippet?.thumbnails),
  })));
}

export async function trending() {
  const key = `t:${state.settings.region}`;
  const hit = cached(key, 3 * HOUR);
  if (hit) return hit;
  const data = await call('videos', {
    part: 'snippet,contentDetails', chart: 'mostPopular', videoCategoryId: '10',
    regionCode: state.settings.region, maxResults: 24,
  });
  return remember(key, (data.items || []).map(toTrack));
}

// Sanatçı (kanal) bilgisi.
export async function artist(channelId) {
  const key = `a:${channelId}`;
  const hit = cached(key, 24 * HOUR);
  if (hit) return hit;
  const data = await call('channels', { part: 'snippet,statistics,contentDetails', id: channelId });
  const c = data.items?.[0];
  if (!c) throw new ApiError('notfound', 'Sanatçı bulunamadı.');
  return remember(key, {
    id: c.id,
    name: cleanChannel(c.snippet?.title),
    thumb: pickThumb(c.snippet?.thumbnails),
    subs: c.statistics?.hiddenSubscriberCount ? null : Number(c.statistics?.subscriberCount) || null,
    uploads: c.contentDetails?.relatedPlaylists?.uploads || null,
  });
}

// Sanatçının son 50 yüklemesi, izlenme sayılarıyla (popüler sıralaması bunlardan çıkar).
export async function artistTracks(info) {
  const key = `at:${info.id}`;
  const hit = cached(key, 6 * HOUR);
  if (hit) return hit;
  let ids = [];
  if (info.uploads) {
    try {
      const data = await call('playlistItems', { part: 'contentDetails', playlistId: info.uploads, maxResults: 50 });
      ids = (data.items || []).map(i => i.contentDetails?.videoId).filter(Boolean);
    } catch (err) {
      // Otomatik oluşturulan sanatçı ("Topic") kanallarının yükleme listesi yoktur.
      if (err.code !== 'notfound') throw err;
    }
  }
  if (!ids.length) {
    const data = await call('search', { part: 'id', channelId: info.id, type: 'video', order: 'viewCount', maxResults: 30 });
    ids = (data.items || []).map(i => i.id?.videoId).filter(Boolean);
  }
  return remember(key, ids.length ? await details(ids, true) : []);
}

export async function artistPlaylists(channelId) {
  const key = `ap:${channelId}`;
  const hit = cached(key, 24 * HOUR);
  if (hit) return hit;
  const data = await call('playlists', { part: 'snippet,contentDetails', channelId, maxResults: 24 });
  return remember(key, (data.items || []).filter(p => p.contentDetails?.itemCount).map(p => ({
    id: p.id,
    title: p.snippet?.title || 'Adsız liste',
    channel: cleanChannel(p.snippet?.channelTitle),
    thumb: pickThumb(p.snippet?.thumbnails),
    count: p.contentDetails.itemCount,
  })));
}

export async function playlist(listId, onProgress) {
  const key = `pl:${listId}`;
  const hit = cached(key, HOUR);
  if (hit) return hit;
  const ids = [];
  let pageToken = '';
  for (let page = 0; page < 6; page++) {
    const data = await call('playlistItems', { part: 'contentDetails', playlistId: listId, maxResults: 50, ...(pageToken && { pageToken }) });
    for (const item of data.items || []) if (item.contentDetails?.videoId) ids.push(item.contentDetails.videoId);
    onProgress?.(ids.length);
    pageToken = data.nextPageToken;
    if (!pageToken) break;
  }
  let title = '';
  let channel = '';
  try {
    const meta = await call('playlists', { part: 'snippet', id: listId });
    title = meta.items?.[0]?.snippet?.title || '';
    channel = cleanChannel(meta.items?.[0]?.snippet?.channelTitle);
  } catch { /* başlık isteğe bağlı */ }
  return remember(key, { title, channel, tracks: await details(ids) });
}

export const testKey = key => call('videos', { part: 'id', chart: 'mostPopular', maxResults: 1 }, key);

export async function oembed(id) {
  let data = null;
  if (window.rai?.oembed) {
    data = await window.rai.oembed(id);
  } else {
    try {
      const res = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(watchUrl(id)));
      if (res.ok) { const json = await res.json(); data = { title: json.title, author: json.author_name }; }
    } catch { /* aşağıda ele alınır */ }
  }
  if (!data || !data.title) throw new ApiError('notfound', 'Video bilgisi alınamadı. Video gizli ya da silinmiş olabilir.');
  return { id, title: data.title, channel: cleanChannel(data.author), channelId: null, thumb: thumbOf(id), duration: null };
}

export async function oembedMany(ids, onProgress) {
  const out = new Array(ids.length).fill(null);
  let next = 0, done = 0;
  const worker = async () => {
    while (next < ids.length) {
      const i = next++;
      try { out[i] = await oembed(ids[i]); } catch { /* erişilemeyen video atlanır */ }
      onProgress?.(++done, ids.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(5, ids.length) }, worker));
  return out.filter(Boolean);
}

// Kimliklerden şarkı listesi: anahtar varsa API, yoksa (ya da kota bittiyse) oEmbed.
export async function tracksByIds(ids, onProgress) {
  if (!ids.length) return [];
  if (hasKey()) {
    try { return await details(ids); } catch { /* oEmbed'e düş */ }
  }
  return oembedMany(ids, onProgress);
}

export async function fetchTrack(id) {
  const [track] = await tracksByIds([id]);
  if (!track) throw new ApiError('notfound', 'Video bilgisi alınamadı. Video gizli ya da silinmiş olabilir.');
  return track;
}

// youtube.com / youtu.be / music.youtube.com bağlantısından video ve liste kimliği çıkarır.
export function parseLink(text) {
  let url;
  try { url = new URL(text.trim()); } catch { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const valid = id => (/^[\w-]{11}$/.test(id || '') ? id : null);
  const list = /^[\w-]{10,64}$/.test(url.searchParams.get('list') || '') ? url.searchParams.get('list') : null;

  let video = null;
  if (host === 'youtu.be') {
    video = valid(url.pathname.slice(1).split('/')[0]);
  } else if (host === 'youtube.com') {
    video = valid(url.searchParams.get('v'));
    const m = /^\/(?:shorts|embed|live)\/([\w-]{11})/.exec(url.pathname);
    if (m) video = m[1];
  } else {
    return null;
  }
  return video || list ? { video, list } : null;
}
