import { state, loadState, saveState, setApiKey } from './store.js';
import * as api from './api.js';
import * as P from './player.js';
import * as L from './library.js';
import {
  $, h, ic, hiRes, fmt, fmtLong, compact, toast, openMenu, closeMenu, menuOpen, menuPos,
  modal, modalOpen, closeModal, openExternal, copyText, sortable,
} from './ui.js';
import { icon } from './icons.js';
import { initAudio, openAudioPanel, audioEnabled, pushAudio, effectLabel } from './audio.js';
import { applyTheme, applyCachedTheme, openThemePicker, themeGrid } from './themes.js';

applyCachedTheme(); // ayarlar okunmadan önce son tasarım

const { player } = P;

const REGIONS = {
  TR: 'Türkiye', US: 'ABD', GB: 'Birleşik Krallık', DE: 'Almanya', FR: 'Fransa', NL: 'Hollanda',
  AZ: 'Azerbaycan', ES: 'İspanya', IT: 'İtalya', BR: 'Brezilya', JP: 'Japonya', KR: 'Güney Kore',
};
// Tür kartları. Kartın adı tek başına aranınca alakasız sonuç döner (ör. "Spor" → çocuk şarkıları).
// Bu yüzden her tür, o türün bilinen bir şarkısından (seed) üretilen karışımla doldurulur:
// karışım, o şarkıyı dinleyenlerin dinlediği bilinen şarkılardan oluşur.
// seed yoksa ya da karışım kurulamazsa "query" aranır; long: uzun kayıtlara izin (lo-fi, çalışma müziği).
const GENRES = [
  { name: 'Türkçe pop', seed: 'Tarkan Yolla', query: 'türkçe pop hit şarkılar' },
  { name: 'Türkçe rap', seed: 'Ezhel Geceler', query: 'türkçe rap hit şarkılar' },
  { name: 'Rock', seed: 'Nirvana Smells Like Teen Spirit', query: 'rock hits best songs' },
  { name: 'Lo-fi', query: 'lofi hip hop beats', long: true },
  { name: 'Elektronik', seed: 'Avicii Levels', query: 'electronic dance music hits' },
  { name: 'Jazz', seed: 'Dave Brubeck Take Five', query: 'jazz classics' },
  { name: 'Klasik müzik', query: 'klasik müzik en güzel eserler', long: true },
  { name: 'Akustik', seed: 'Yüzyüzeyken Konuşuruz Dinle Beni Bi', query: 'akustik türkçe şarkılar' },
  { name: 'Arabesk', seed: 'Müslüm Gürses Affet', query: 'arabesk damar şarkılar' },
  { name: '90’lar', seed: 'Tarkan Hepsi Senin Mi', query: '90lar türkçe pop şarkılar' },
  { name: 'Türk halk müziği', seed: 'Neşet Ertaş Neredesin Sen', query: 'türk halk müziği türküler' },
  { name: 'Çalışırken', query: 'ders çalışma müziği odaklanma', long: true },
  { name: 'Spor', seed: 'Eminem Till I Collapse', query: 'gym workout motivation songs' },
  { name: 'Yolculuk', seed: 'MFÖ Ele Güne Karşı', query: 'yol şarkıları türkçe' },
  { name: 'K-pop', seed: 'BTS Dynamite', query: 'kpop hits' },
  { name: 'Latin', seed: 'Luis Fonsi Despacito', query: 'latin hits reggaeton' },
];
const SEARCH_TABS = [['tracks', 'Şarkılar'], ['artists', 'Sanatçılar'], ['playlists', 'Çalma listeleri']];
const SHORTCUTS = [
  ['Boşluk', 'Çal / duraklat'], ['Ctrl + →', 'Sonraki şarkı'], ['Ctrl + ←', 'Önceki şarkı'],
  ['Ctrl + ↑ / ↓', 'Sesi artır / azalt'], ['Ctrl + S', 'Karışık çalmayı aç / kapat'], ['Ctrl + R', 'Tekrar modunu değiştir'],
  ['Ctrl + B', 'A-B tekrar noktası koy / kaldır'], ['Ctrl + K', 'Aramaya git'], ['Alt + ← / →', 'Geri / ileri'], ['F11', 'Tam ekran'], ['Ctrl + /', 'Bu pencere'],
];
const PLAYER_ERRORS = {
  2: 'Video bağlantısı geçersiz.',
  5: 'Oynatıcı bu videoyu açamadı.',
  100: 'Video bulunamadı; silinmiş ya da gizlenmiş olabilir.',
  101: 'Bu video uygulamada oynatılamıyor.',
  150: 'Bu video uygulamada oynatılamıyor.',
  153: 'Oynatıcı yapılandırma hatası.',
};

/* ================= Gezinme ================= */

const nav = { stack: [{ name: 'home' }], pos: 0 };
const route = () => nav.stack[nav.pos];
let renderSeq = 0;

function go(next) {
  if (JSON.stringify(route()) === JSON.stringify(next)) { render(); return; }
  nav.stack = nav.stack.slice(0, nav.pos + 1);
  nav.stack.push(next);
  nav.pos++;
  render();
}
function back() { if (nav.pos > 0) { nav.pos--; render(); } }
function fwd() { if (nav.pos < nav.stack.length - 1) { nav.pos++; render(); } }

function render(keepScroll = false) {
  const seq = ++renderSeq;
  const r = route();
  const view = $('#view');
  const top = view.scrollTop;
  closeMenu();
  view.replaceChildren();

  $('#nav-back').disabled = nav.pos === 0;
  $('#nav-fwd').disabled = nav.pos >= nav.stack.length - 1;
  $('#search').value = r.name === 'search' && !r.title ? r.q : '';
  renderLibrary();

  if (r.name === 'home') viewHome(view, seq);
  else if (r.name === 'browse') viewBrowse(view);
  else if (r.name === 'search') viewSearch(view, seq, r);
  else if (r.name === 'liked') viewCollection(view, { kind: 'liked', title: 'Beğenilenler', tracks: state.liked });
  else if (r.name === 'artist') viewArtist(view, seq, r.id);
  else if (r.name === 'remote') viewRemote(view, seq, r.id);
  else if (r.name === 'stats') viewStats(view);
  else if (r.name === 'genre') viewGenre(view, seq, r.id);
  else if (r.name === 'settings') viewSettings(view);
  else if (r.name === 'playlist') {
    const playlist = L.findPlaylist(r.id);
    if (playlist) viewCollection(view, { kind: 'playlist', title: playlist.name, tracks: playlist.tracks, playlist });
    else view.append(emptyBox('Çalma listesi bulunamadı', 'Bu liste silinmiş.'));
  }
  view.scrollTop = keepScroll ? top : 0;
  if (!keepScroll) {                 // sayfa değişiminde yumuşak giriş animasyonu
    view.classList.remove('enter');
    void view.offsetWidth;
    view.classList.add('enter');
  }
  markActive();
  refreshLikes();
}

/* ================= Ortak parçalar ================= */

function greeting() {
  const hour = new Date().getHours();
  if (hour < 5) return 'İyi geceler';
  if (hour < 12) return 'Günaydın';
  if (hour < 18) return 'İyi günler';
  return 'İyi akşamlar';
}

const section = (title, content) => h('section', { class: 'section' }, h('h2', {}, title), content);
const emptyBox = (title, text, extra) => h('div', { class: 'empty' }, h('strong', {}, title), text, extra || null);

function errorBox(err) {
  const box = h('div', { class: 'empty err', role: 'alert' }, h('strong', {}, 'Yüklenemedi'), err.message || 'Bilinmeyen hata.');
  if (['badkey', 'forbidden', 'nokey'].includes(err.code)) box.append(h('div', {}, h('button', { class: 'btn', onclick: openSettings }, 'Ayarları aç')));
  else if (err.code === 'network') box.append(h('div', {}, h('button', { class: 'btn', onclick: () => render() }, 'Yeniden dene')));
  return box;
}

function keyCard() {
  return h('div', { class: 'info-card' },
    h('div', { class: 'badge' }, ic('key')),
    h('div', {},
      h('h3', {}, 'Aramayı açmak için API anahtarı ekle'),
      h('p', {}, 'Arama, sanatçı sayfaları ve popüler listeler için ücretsiz bir API anahtarı gerekir. Anahtar olmadan da bağlantı yapıştırarak şarkı ve çalma listesi ekleyebilirsin.'),
      h('div', { class: 'btns' },
        h('button', { class: 'btn primary', onclick: openSettings }, 'Anahtar ekle'),
        h('button', { class: 'btn', onclick: () => openLinkDialog() }, 'Bağlantı yapıştır'))));
}

const skeletonGrid = (count = 8) => h('div', { class: 'grid', 'aria-busy': 'true' }, Array.from({ length: count }, () => h('div', { class: 'skel card-s' })));
const skeletonRows = (count = 8) => h('div', { 'aria-busy': 'true' }, Array.from({ length: count }, () => h('div', { class: 'skel row-s' })));

function likeButton(track) {
  return h('button', { class: 'ib round like', dataset: { like: track.id }, onclick: e => { e.stopPropagation(); L.toggleLike(track); } });
}

function refreshLikes() {
  document.querySelectorAll('[data-like]').forEach(btn => {
    const on = L.isLiked(btn.dataset.like);
    btn.classList.toggle('on', on);
    btn.replaceChildren(ic(on ? 'heartFill' : 'heart'));
    btn.title = on ? 'Beğenilenlerden çıkar' : 'Beğen';
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-pressed', String(on));
  });
}

// Sanatçı adına tıklanınca sanatçı sayfası açılır (kanal kimliği biliniyorsa).
function artistLink(track, cls) {
  if (!track.channelId) return h('div', { class: cls }, track.channel);
  return h('div', { class: cls }, h('button', {
    class: 'sub-link', title: 'Sanatçıya git',
    onclick: e => { e.stopPropagation(); go({ name: 'artist', id: track.channelId }); },
  }, track.channel));
}

// ctx: { playlistId, onMove(from, to) } — onMove verilirse satırlar sürüklenerek sıralanır.
function trackList(tracks, ctx = {}) {
  const list = h('div', { class: 'tracks', role: 'list' });
  tracks.forEach((track, i) => {
    const play = () => P.playList(tracks, i, { shuffle: false });
    list.append(h('div', {
      class: 'row', role: 'listitem', tabindex: '0', dataset: { id: track.id, i: String(i) },
      draggable: ctx.onMove ? 'true' : null,
      'aria-label': `${track.title}, ${track.channel}`,
      onclick: e => { if (!e.target.closest('button')) play(); },
      onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) play(); },
      oncontextmenu: e => { e.preventDefault(); trackMenu(e, track, ctx); },
    },
      h('div', { class: 'row-n' },
        h('span', { class: 'num' }, String(i + 1)),
        h('span', { class: 'eq', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
        ic('play', 'row-play')),
      h('img', { class: 'row-thumb', src: track.thumb, alt: '', loading: 'lazy', draggable: 'false' }),
      h('div', { class: 'row-meta' },
        h('div', { class: 'row-title' }, track.title),
        artistLink(track, 'row-sub')),
      likeButton(track),
      h('div', { class: 'row-dur' }, fmt(track.duration)),
      h('button', { class: 'ib round more', title: 'Diğer seçenekler', 'aria-label': 'Diğer seçenekler', 'aria-haspopup': 'menu', onclick: e => trackMenu(e, track, ctx) }, ic('more'))));
  });
  if (ctx.onMove) sortable(list, '.row', ctx.onMove);
  return list;
}

function cardGrid(tracks) {
  const grid = h('div', { class: 'grid' });
  tracks.forEach((track, i) => {
    const play = () => P.playList(tracks, i, { shuffle: false });
    grid.append(h('div', {
      class: 'card', role: 'button', tabindex: '0', dataset: { id: track.id },
      'aria-label': `${track.title}, ${track.channel}`,
      onclick: play,
      onkeydown: e => { if (e.key === 'Enter') play(); },
      oncontextmenu: e => { e.preventDefault(); trackMenu(e, track); },
    },
      h('div', { class: 'card-cover' },
        hiRes(h('img', { alt: '', loading: 'lazy' }), track.id),
        h('span', { class: 'card-play' }, ic('play'))),
      h('div', { class: 'card-title' }, track.title),
      h('div', { class: 'card-sub' }, track.channel)));
  });
  return grid;
}

function artistGrid(artists) {
  return h('div', { class: 'grid' }, artists.map(a => {
    const open = () => go({ name: 'artist', id: a.id });
    return h('div', {
      class: 'card', role: 'button', tabindex: '0', 'aria-label': `${a.name}, sanatçı`,
      onclick: open, onkeydown: e => { if (e.key === 'Enter') open(); },
    },
      h('div', { class: 'card-cover round' }, a.thumb ? h('img', { src: a.thumb, alt: '', loading: 'lazy' }) : ic('user')),
      h('div', { class: 'card-title' }, a.name),
      h('div', { class: 'card-sub' }, 'Sanatçı'));
  }));
}

function playlistGrid(lists) {
  return h('div', { class: 'grid' }, lists.map(p => {
    const open = () => go({ name: 'remote', id: p.id });
    const videoId = /\/vi\/([\w-]{11})\//.exec(p.thumb || '')?.[1]; // liste kapağı bir videonun görselidir
    const image = !p.thumb ? ic('note') : videoId ? hiRes(h('img', { alt: '', loading: 'lazy' }), videoId) : h('img', { src: p.thumb, alt: '', loading: 'lazy' });
    return h('div', {
      class: 'card', role: 'button', tabindex: '0', 'aria-label': `${p.title}, çalma listesi`,
      onclick: open, onkeydown: e => { if (e.key === 'Enter') open(); },
    },
      h('div', { class: 'card-cover' }, image),
      h('div', { class: 'card-title' }, p.title),
      h('div', { class: 'card-sub' }, p.count ? `${p.count} şarkı · ${p.channel}` : p.channel));
  }));
}

function markActive() {
  const cur = player.current;
  document.querySelectorAll('#view [data-id]').forEach(el => {
    const on = !!cur && el.dataset.id === cur.id;
    el.classList.toggle('active', on);
    el.classList.toggle('playing', on && player.playing);
  });
}

function coverFor(kind, tracks) {
  if (kind === 'liked') return h('div', { class: 'col-cover liked' }, ic('heartFill'));
  const thumbs = [...new Set(tracks.map(t => t.thumb))];
  if (thumbs.length >= 4) return h('div', { class: 'col-cover mosaic' }, thumbs.slice(0, 4).map(src => h('img', { src, alt: '' })));
  return h('div', { class: 'col-cover' }, tracks[0] ? hiRes(h('img', { alt: '' }), tracks[0].id) : ic('note'));
}

/* ================= Görünümler ================= */

function quickTiles() {
  const items = [
    { label: 'Beğenilenler', liked: true, run: () => go({ name: 'liked' }) },
    ...state.playlists.slice(0, 5).map(p => ({ label: p.name, thumb: p.tracks[0]?.thumb, run: () => go({ name: 'playlist', id: p.id }) })),
    ...state.artists.slice(0, 2).map(a => ({ label: a.name, thumb: a.thumb, round: true, run: () => go({ name: 'artist', id: a.id }) })),
  ];
  if (items.length < 2) return null;
  return h('div', { class: 'tiles' }, items.map(item => h('button', { class: 'tile', onclick: item.run },
    h('span', { class: 'tile-img' + (item.liked ? ' liked' : '') + (item.round ? ' round' : '') },
      item.liked ? ic('heartFill') : item.thumb ? h('img', { src: item.thumb, alt: '', loading: 'lazy' }) : ic('note')),
    h('span', { class: 'tile-name' }, item.label))));
}

async function viewHome(root, seq) {
  root.append(h('h1', {}, greeting()));
  const tiles = quickTiles();
  if (tiles) root.append(tiles);
  if (state.recent.length) root.append(section('Son çalınanlar', cardGrid(state.recent.slice(0, 12))));
  const top = L.topPlayed(12);
  if (top.length >= 4) root.append(section('En çok dinlediklerin', cardGrid(top)));
  if (state.artists.length) root.append(section('Takip ettiğin sanatçılar', artistGrid(state.artists.slice(0, 12))));

  if (!api.hasKey()) { root.append(keyCard()); return; }

  const region = REGIONS[state.settings.region] || state.settings.region;
  const holder = h('div', {}, skeletonGrid());
  root.append(section(`${region}: şu an popüler müzikler`, holder));
  try {
    const tracks = await api.trending();
    if (seq !== renderSeq) return;
    holder.replaceChildren(tracks.length ? cardGrid(tracks) : emptyBox('Liste boş', 'Bu bölge için popüler müzik listesi dönmedi.'));
  } catch (err) {
    if (seq !== renderSeq) return;
    holder.replaceChildren(errorBox(err));
  }
  markActive();
}

function viewBrowse(root) {
  root.append(h('h1', {}, 'Ara'));
  if (state.searches.length) {
    root.append(section('Son aramalar', h('div', { class: 'chips' },
      state.searches.map(q => h('button', { class: 'chip', onclick: () => go({ name: 'search', q }) }, ic('clock'), q)),
      h('button', { class: 'chip ghost', onclick: () => { L.clearSearches(); render(); } }, 'Temizle'))));
  }
  root.append(section('Hepsine göz at', h('div', { class: 'genres' },
    GENRES.map((genre, i) => {
      const art = h('span', { class: 'genre-art', 'aria-hidden': 'true' });
      art.innerHTML = genreArt(i); // yerinde üretilen sabit SVG
      return h('button', { class: 'genre', onclick: () => go({ name: 'genre', id: genre.name }) }, art, h('span', { class: 'genre-name' }, genre.name));
    }))));
}

// Tür kartları için tek renkli soyut desenler (her türe farklı, her açılışta aynı).
function genreArt(i) {
  const rnd = n => { const x = Math.sin((i + 1) * 91.17 + n * 13.37) * 43758.5453; return x - Math.floor(x); };
  const fill = 'fill="currentColor" stroke="none"';
  const kind = i % 8;
  let body = '';
  if (kind === 0) {            // halkalar
    for (let k = 1; k <= 7; k++) body += `<circle cx="${150 + rnd(1) * 16}" cy="${70 + rnd(2) * 14}" r="${k * 11}"/>`;
  } else if (kind === 1) {     // ekolayzır çubukları
    for (let k = 0; k < 10; k++) { const hgt = 14 + rnd(k) * 66; body += `<rect ${fill} x="${72 + k * 12}" y="${96 - hgt}" width="6.5" height="${hgt.toFixed(1)}" rx="3.2"/>`; }
  } else if (kind === 2) {     // dalgalar
    const period = 8 + rnd(1) * 9;
    for (let k = 0; k < 6; k++) {
      let d = '';
      for (let x = 50; x <= 200; x += 4) d += `${x === 50 ? 'M' : 'L'}${x} ${(34 + k * 10 + Math.sin(x / period + k * 0.7) * (11 - k)).toFixed(1)}`;
      body += `<path d="${d}"/>`;
    }
  } else if (kind === 3) {     // nokta ızgarası
    for (let y = 0; y < 7; y++) for (let x = 0; x < 9; x++) body += `<circle ${fill} cx="${84 + x * 13}" cy="${12 + y * 13}" r="${(0.9 + rnd(x * 7 + y) * 2.4).toFixed(1)}"/>`;
  } else if (kind === 4) {     // plak
    for (let k = 2; k <= 8; k++) body += `<circle cx="150" cy="70" r="${k * 8}"/>`;
    body += `<circle ${fill} cx="150" cy="70" r="5"/>`;
  } else if (kind === 5) {     // ışınlar
    for (let k = 0; k < 16; k++) {
      const a = Math.PI + (k / 15) * (Math.PI / 2);
      const len = 46 + rnd(k) * 78;
      body += `<path d="M190 96 L${(190 + Math.cos(a) * len).toFixed(1)} ${(96 + Math.sin(a) * len).toFixed(1)}"/>`;
    }
  } else if (kind === 6) {     // çapraz şeritler
    for (let k = 0; k < 10; k++) body += `<path d="M${70 + k * 15} 104 L${104 + k * 15} -8"/>`;
  } else {                     // köşeden yaylar
    for (let k = 1; k <= 7; k++) body += `<circle cx="190" cy="${rnd(1) > 0.5 ? 96 : 0}" r="${k * 15}"/>`;
  }
  return `<svg viewBox="0 0 190 96" preserveAspectRatio="xMaxYMid slice" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">${body}</svg>`;
}

// Türün şarkıları: önce bilinen şarkıdan karışım, olmazsa arama. Sonuç 12 saat önbellekte kalır.
async function genreTracks(genre) {
  const key = 'g:' + genre.name;
  const hit = api.cacheGet(key, 12 * 36e5);
  if (hit) return hit;
  if (genre.seed) {
    try {
      const seedId = await api.seedVideo(genre.seed);
      if (seedId) {
        const ids = await P.readPlaylistIds('RD' + seedId, $('#aux-player'));
        const tracks = (await api.tracksByIds(ids.slice(0, 50))).filter(api.looksLikeSong);
        if (tracks.length >= 8) return api.cachePut(key, tracks);
      }
    } catch { /* karışım kurulamadı: aramaya düş */ }
  }
  return api.search(genre.query, { long: !!genre.long });
}

async function viewGenre(root, seq, name) {
  const genre = GENRES.find(g => g.name === name);
  if (!genre) { root.append(emptyBox('Tür bulunamadı', '')); return; }
  root.append(h('h1', {}, genre.name));
  if (!api.hasKey()) { root.append(keyCard()); return; }
  const holder = h('div', { class: 'results' }, skeletonRows());
  root.append(holder);
  try {
    const tracks = await genreTracks(genre);
    if (seq !== renderSeq) return;
    if (!tracks.length) { holder.replaceChildren(emptyBox('Sonuç bulunamadı', 'Bu tür için şarkı getirilemedi.')); return; }
    holder.replaceChildren(
      h('div', { class: 'col-acts' },
        h('button', { class: 'btn primary big', onclick: () => P.playList(tracks, 0, { shuffle: false }) }, ic('play'), 'Çal'),
        h('button', { class: 'btn big', onclick: () => P.playList(tracks, Math.floor(Math.random() * tracks.length), { shuffle: true }) }, ic('shuffle'), 'Karışık çal'),
        h('span', { class: 'col-sub' }, `${tracks.length} şarkı`)),
      trackList(tracks));
  } catch (err) {
    if (seq !== renderSeq) return;
    holder.replaceChildren(errorBox(err));
  }
  markActive();
  refreshLikes();
}

async function viewSearch(root, seq, r) {
  const tab = r.tab || 'tracks';
  root.append(h('h1', {}, r.title || `“${r.q}” için sonuçlar`));
  if (!api.hasKey()) { root.append(keyCard()); return; }

  root.append(h('div', { class: 'tabs big', role: 'tablist' }, SEARCH_TABS.map(([id, label]) => h('button', {
    class: 'tab' + (id === tab ? ' active' : ''), role: 'tab', 'aria-selected': String(id === tab),
    onclick: () => { if (id !== tab) { nav.stack[nav.pos] = { ...r, tab: id }; render(); } },
  }, label))));

  const holder = h('div', { class: 'results' }, tab === 'tracks' ? skeletonRows() : skeletonGrid());
  root.append(holder);
  try {
    let content = null;
    if (tab === 'tracks') { const tracks = await api.search(r.q, { long: !!r.long }); if (tracks.length) content = trackList(tracks); }
    else if (tab === 'artists') { const list = await api.searchArtists(r.q); if (list.length) content = artistGrid(list); }
    else { const list = await api.searchPlaylists(r.q); if (list.length) content = playlistGrid(list); }
    if (seq !== renderSeq) return;
    holder.replaceChildren(content || emptyBox('Sonuç bulunamadı', 'Başka bir yazımla ya da sanatçı adıyla dene.'));
  } catch (err) {
    if (seq !== renderSeq) return;
    holder.replaceChildren(errorBox(err));
  }
  markActive();
  refreshLikes();
}

async function viewArtist(root, seq, id) {
  if (!api.hasKey()) { root.append(h('h1', {}, 'Sanatçı'), keyCard()); return; }
  const holder = h('div', {}, skeletonRows(6));
  root.append(holder);
  try {
    const info = await api.artist(id);
    const tracks = await api.artistTracks(info);
    if (seq !== renderSeq) return;
    const popular = [...tracks].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 10);

    const follow = h('button', { class: 'btn big' });
    const paintFollow = () => {
      const on = L.isFollowing(id);
      follow.textContent = on ? 'Takip ediliyor' : 'Takip et';
      follow.classList.toggle('on', on);
      follow.setAttribute('aria-pressed', String(on));
    };
    follow.addEventListener('click', () => { L.toggleFollow(info); paintFollow(); });
    paintFollow();

    holder.replaceChildren(...[
      h('div', { class: 'col-head' },
        h('div', { class: 'col-cover round' }, info.thumb ? h('img', { src: info.thumb, alt: '' }) : ic('user')),
        h('div', { class: 'col-info' },
          h('div', { class: 'col-kind' }, 'Sanatçı'),
          h('h1', {}, info.name),
          h('div', { class: 'col-sub' }, info.subs ? `${compact(info.subs)} abone` : ''))),
      h('div', { class: 'col-acts' },
        h('button', { class: 'btn primary big', disabled: !popular.length, onclick: () => P.playList(popular, 0, { shuffle: false }) }, ic('play'), 'Çal'),
        h('button', { class: 'btn big', disabled: !tracks.length, onclick: () => P.playList(tracks, Math.floor(Math.random() * tracks.length), { shuffle: true }) }, ic('shuffle'), 'Karışık çal'),
        follow),
      popular.length ? section('Popüler', trackList(popular)) : emptyBox('Şarkı bulunamadı', 'Bu sanatçının oynatılabilir yüklemesi yok.'),
      tracks.length > 10 ? section('Son çıkanlar', cardGrid(tracks.slice(0, 12))) : null,
    ].filter(Boolean));
    markActive();
    refreshLikes();

    const lists = await api.artistPlaylists(id).catch(() => []);
    if (seq !== renderSeq || !lists.length) return;
    holder.append(section('Çalma listeleri', playlistGrid(lists)));
  } catch (err) {
    if (seq !== renderSeq) return;
    holder.replaceChildren(errorBox(err));
  }
}

// Başkasının çalma listesi (kitaplığa kaydedilmeden önizleme).
async function viewRemote(root, seq, listId) {
  if (!api.hasKey()) {
    root.append(h('h1', {}, 'Çalma listesi'), h('div', { class: 'info-card' },
      h('div', { class: 'badge' }, ic('note')),
      h('div', {},
        h('h3', {}, 'Bu listeyi kitaplığına aktar'),
        h('p', {}, 'API anahtarı olmadan listeler önizlenemez, ama kitaplığına aktarıp dinleyebilirsin.'),
        h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: () => openLinkDialog(api.listUrl(listId)) }, 'İçe aktar')))));
    return;
  }
  const holder = h('div', {}, skeletonRows(6));
  root.append(holder);
  try {
    const data = await api.playlist(listId);
    if (seq !== renderSeq) return;
    const { tracks } = data;
    const total = tracks.reduce((sum, t) => sum + (t.duration || 0), 0);
    holder.replaceChildren(
      h('div', { class: 'col-head' }, coverFor('playlist', tracks),
        h('div', { class: 'col-info' },
          h('div', { class: 'col-kind' }, 'Çalma listesi'),
          h('h1', {}, data.title || 'Çalma listesi'),
          h('div', { class: 'col-sub' }, [data.channel, `${tracks.length} şarkı`, total ? fmtLong(total) : ''].filter(Boolean).join(' · ')))),
      h('div', { class: 'col-acts' },
        h('button', { class: 'btn primary big', disabled: !tracks.length, onclick: () => P.playList(tracks, 0, { shuffle: false }) }, ic('play'), 'Çal'),
        h('button', { class: 'btn big', disabled: !tracks.length, onclick: () => P.playList(tracks, Math.floor(Math.random() * tracks.length), { shuffle: true }) }, ic('shuffle'), 'Karışık çal'),
        h('button', { class: 'btn big', disabled: !tracks.length, onclick: () => {
          const saved = L.createPlaylist(data.title || 'Çalma listesi', tracks);
          toast(`“${saved.name}” kitaplığına kaydedildi`);
          go({ name: 'playlist', id: saved.id });
        } }, ic('plus'), 'Kitaplığa kaydet')),
      tracks.length ? trackList(tracks) : emptyBox('Liste boş', 'Bu listede oynatılabilir şarkı yok.'));
    markActive();
    refreshLikes();
  } catch (err) {
    if (seq !== renderSeq) return;
    holder.replaceChildren(errorBox(err));
  }
}

const viewOpts = new Map(); // liste başına sıralama ve filtre (oturum boyunca)
const SORTS = { custom: 'Özel sıra', title: 'Başlık', artist: 'Sanatçı', duration: 'Süre' };

function viewCollection(root, { kind, title, tracks, playlist }) {
  const key = playlist ? playlist.id : 'liked';
  if (!viewOpts.has(key)) viewOpts.set(key, { sort: 'custom', q: '' });
  const opts = viewOpts.get(key);
  const total = tracks.reduce((sum, t) => sum + (t.duration || 0), 0);

  root.append(h('div', { class: 'col-head' }, coverFor(kind, tracks),
    h('div', { class: 'col-info' },
      h('div', { class: 'col-kind' }, kind === 'liked' ? 'Koleksiyon' : 'Çalma listesi'),
      h('h1', {}, title),
      h('div', { class: 'col-sub' }, `${tracks.length} şarkı` + (total ? ` · ${fmtLong(total)}` : '')))));

  const filter = h('input', { class: 'field slim', type: 'search', placeholder: 'Bu listede ara', 'aria-label': 'Bu listede ara', value: opts.q, spellcheck: 'false' });
  const sort = h('select', { class: 'field slim', 'aria-label': 'Sıralama' },
    Object.entries(SORTS).map(([id, label]) => h('option', { value: id, selected: id === opts.sort }, label)));

  const actions = h('div', { class: 'col-acts' },
    h('button', { class: 'btn primary big', disabled: !tracks.length, onclick: () => P.playList(shown(), 0, { shuffle: false }) }, ic('play'), 'Çal'),
    h('button', { class: 'btn big', disabled: !tracks.length, onclick: () => { const list = shown(); P.playList(list, Math.floor(Math.random() * list.length), { shuffle: true }); } }, ic('shuffle'), 'Karışık çal'));
  if (playlist) {
    actions.append(
      h('button', { class: 'ib round', title: 'Yeniden adlandır', 'aria-label': 'Yeniden adlandır', onclick: () => renamePlaylistDialog(playlist) }, ic('pencil')),
      h('button', { class: 'ib round', title: 'Listeyi sil', 'aria-label': 'Listeyi sil', onclick: () => deletePlaylistDialog(playlist) }, ic('trash')));
  }
  if (tracks.length > 1) actions.append(h('div', { class: 'col-tools' }, filter, sort));
  root.append(actions);

  const holder = h('div');
  root.append(holder);

  function shown() {
    let list = tracks;
    const q = opts.q.trim().toLocaleLowerCase('tr');
    if (q) list = list.filter(t => `${t.title} ${t.channel}`.toLocaleLowerCase('tr').includes(q));
    if (opts.sort === 'title') list = [...list].sort((a, b) => a.title.localeCompare(b.title, 'tr'));
    else if (opts.sort === 'artist') list = [...list].sort((a, b) => a.channel.localeCompare(b.channel, 'tr'));
    else if (opts.sort === 'duration') list = [...list].sort((a, b) => (a.duration || 0) - (b.duration || 0));
    return list;
  }

  function draw() {
    const list = shown();
    const canMove = !!playlist && opts.sort === 'custom' && !opts.q.trim();
    if (list.length) {
      holder.replaceChildren(trackList(list, {
        playlistId: playlist?.id,
        onMove: canMove ? (from, to) => L.moveInPlaylist(playlist.id, from, to) : null,
      }));
    } else if (tracks.length) {
      holder.replaceChildren(emptyBox('Eşleşen şarkı yok', 'Filtreyi değiştir ya da temizle.'));
    } else if (kind === 'liked') {
      holder.replaceChildren(emptyBox('Henüz beğendiğin şarkı yok', 'Bir şarkının yanındaki kalbe dokun, burada birikir.'));
    } else {
      holder.replaceChildren(emptyBox('Bu liste boş', 'Bir şarkının ⋯ menüsünden “Çalma listesine ekle”yi seç ya da bağlantı yapıştır.'));
    }
    markActive();
    refreshLikes();
  }

  filter.addEventListener('input', () => { opts.q = filter.value; draw(); });
  sort.addEventListener('change', () => { opts.sort = sort.value; draw(); });
  draw();
}

// Dinleme istatistikleri: süre, günlük grafik, en çok dinlenen şarkı ve sanatçılar.
function viewStats(root) {
  root.append(h('h1', {}, 'İstatistikler'));
  const total = L.listenTotal();
  const plays = Object.values(state.stats).reduce((sum, s) => sum + s.n, 0);
  if (!total && !plays) {
    root.append(emptyBox('Henüz veri yok', 'Dinledikçe burada süre, günlük grafik ve en çok dinlediklerin birikir. Veriler yalnızca bu bilgisayarda tutulur.'));
    return;
  }
  const time = s => (s >= 60 ? fmtLong(s) : `${Math.round(s)} sn`);
  root.append(h('div', { class: 'stat-cards' },
    [['Bugün', time(L.listenSince(1))], ['Son 7 gün', time(L.listenSince(7))], ['Toplam', time(total)], ['Çalınan şarkı', String(plays)]]
      .map(([label, value]) => h('div', { class: 'stat-card' }, h('b', {}, value), h('span', {}, label)))));

  // Son 14 gün
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (13 - i)); return d; });
  const values = days.map(d => state.listen[L.dayKey(d)] || 0);
  const peak = Math.max(60, ...values);
  root.append(section('Son 14 gün', h('div', { class: 'chart', role: 'img', 'aria-label': 'Son 14 günün günlük dinleme süresi' },
    days.map((d, i) => h('div', { class: 'chart-col' + (i === 13 ? ' today' : ''), title: `${d.toLocaleDateString('tr', { day: 'numeric', month: 'long' })}: ${time(values[i])}` },
      h('div', { class: 'chart-bar', style: `height:${Math.max(1.5, (values[i] / peak) * 100)}%` }),
      h('small', {}, d.toLocaleDateString('tr', { weekday: 'short' })))))));

  const top = L.topTracks(10);
  if (top.length) {
    const list = trackList(top.map(t => t.track));
    list.querySelectorAll('.row-sub').forEach((el, i) => el.append(h('span', { class: 'row-plays' }, ` · ${top[i].n} kez${top[i].s >= 60 ? ' · ' + fmtLong(top[i].s) : ''}`)));
    root.append(section('En çok dinlediğin şarkılar', list));
  }

  const artists = L.topArtists(8);
  if (artists.length) {
    root.append(section('En çok dinlediğin sanatçılar', h('div', { class: 'ranks' }, artists.map((a, i) => h('div', { class: 'rank' },
      h('span', { class: 'rank-n' }, String(i + 1)),
      a.channelId
        ? h('button', { class: 'sub-link rank-name', onclick: () => go({ name: 'artist', id: a.channelId }) }, a.name)
        : h('span', { class: 'rank-name' }, a.name),
      h('span', { class: 'rank-meta' }, `${a.n} kez${a.s >= 60 ? ' · ' + fmtLong(a.s) : ''}`))))));
  }
}

/* ================= Menüler ================= */

function trackMenu(e, track, ctx = {}) {
  e.stopPropagation();
  const pos = menuPos(e);
  openMenu(pos, [
    { label: 'Sıradaki olarak çal', icon: 'next', run: () => { P.playNext(track); toast('Sıradaki şarkı olarak eklendi'); } },
    { label: 'Sıraya ekle', icon: 'queue', run: () => { P.addToQueue(track); toast('Sıraya eklendi'); } },
    'sep',
    { label: L.isLiked(track.id) ? 'Beğenilenlerden çıkar' : 'Beğenilenlere ekle', icon: 'heart', run: () => L.toggleLike(track) },
    { label: 'Çalma listesine ekle', icon: 'plus', keep: true, run: () => openMenu(pos, playlistMenu(track)) },
    ctx.playlistId && { label: 'Bu listeden çıkar', icon: 'trash', danger: true, run: () => L.removeFromPlaylist(ctx.playlistId, track.id) },
    'sep',
    { label: 'Şarkı radyosuna git', icon: 'radio', run: () => startRadio(track) },
    { label: L.isBlocked(track.id) ? 'Yeniden öner' : 'Bunu bana önerme', icon: 'block', run: () => {
      L.toggleBlock(track.id);
      toast(L.isBlocked(track.id) ? 'Radyoda ve otomatik çalmada artık çıkmayacak' : 'Yeniden önerilebilir');
    } },
    track.channelId && { label: 'Sanatçıya git', icon: 'user', run: () => go({ name: 'artist', id: track.channelId }) },
    'sep',
    { label: 'Şarkı bağlantısını kopyala', icon: 'copy', run: async () => toast((await copyText(api.watchUrl(track.id))) ? 'Bağlantı kopyalandı' : 'Kopyalanamadı') },
    { label: 'Tarayıcıda aç', icon: 'external', run: () => openExternal(api.watchUrl(track.id)) },
  ]);
}

function addTo(playlistId, track) {
  const playlist = L.findPlaylist(playlistId);
  const result = L.addToPlaylist(playlistId, track);
  if (result === 'added') toast(`“${playlist.name}” listesine eklendi`);
  else if (result === 'duplicate') toast(`Zaten “${playlist.name}” listesinde`);
}

function playlistMenu(track) {
  const items = [
    { heading: 'Çalma listesine ekle' },
    { label: 'Yeni çalma listesi', icon: 'plus', run: () => nameDialog({ title: 'Yeni çalma listesi', done: name => { const p = L.createPlaylist(name, [track]); toast(`“${p.name}” oluşturuldu`); } }) },
  ];
  if (state.playlists.length) items.push('sep');
  for (const p of state.playlists) items.push({ label: p.name, icon: 'note', run: () => addTo(p.id, track) });
  return items;
}

/* ================= Pencereler ================= */

function nameDialog({ title, value = '', label = 'Oluştur', done }) {
  const input = h('input', { class: 'field', type: 'text', maxlength: '80', placeholder: 'Çalma listesi adı', value });
  modal({
    title,
    body: h('label', { class: 'lbl' }, 'Ad', input),
    actions: [
      { label: 'Vazgeç' },
      { label, primary: true, submit: true, run: close => { const name = input.value.trim(); if (!name) { input.focus(); return; } close(); done(name); } },
    ],
  });
  input.select();
}

function renamePlaylistDialog(playlist) {
  nameDialog({ title: 'Yeniden adlandır', value: playlist.name, label: 'Kaydet', done: name => L.renamePlaylist(playlist.id, name) });
}

function deletePlaylistDialog(playlist) {
  modal({
    title: 'Çalma listesi silinsin mi?',
    body: h('p', {}, `“${playlist.name}” ve içindeki ${playlist.tracks.length} şarkı kaydı kitaplığından kaldırılacak. Bu işlem geri alınamaz.`),
    actions: [
      { label: 'Vazgeç' },
      { label: 'Sil', danger: true, run: close => {
        const viewing = route().name === 'playlist' && route().id === playlist.id;
        L.deletePlaylist(playlist.id);
        close();
        toast('Çalma listesi silindi');
        if (viewing) go({ name: 'home' });
      } },
    ],
  });
}

function shortcutsDialog() {
  modal({
    title: 'Klavye kısayolları',
    body: h('dl', { class: 'keys' }, SHORTCUTS.flatMap(([keys, what]) => [h('dt', {}, h('kbd', {}, keys)), h('dd', {}, what)])),
    actions: [{ label: 'Kapat', primary: true }],
  });
}

async function exportBackup() {
  if (!window.rai?.exportBackup) { toast('Yedekleme yalnızca masaüstü uygulamasında çalışır.'); return; }
  const name = await window.rai.exportBackup(JSON.stringify(L.exportLibrary(), null, 2));
  if (name) toast(`Yedek kaydedildi: ${name}`);
}

async function importBackup() {
  if (!window.rai?.importBackup) { toast('Yedekleme yalnızca masaüstü uygulamasında çalışır.'); return; }
  const file = await window.rai.importBackup();
  if (!file) return;
  try {
    if (file.error) throw new Error(file.error);
    let data;
    try { data = JSON.parse(file.raw); } catch { throw new Error('Dosya okunamadı; bozuk olabilir.'); }
    const added = L.importLibrary(data);
    pushAudio();
    paintAudioButton();
    toast(`İçe aktarıldı: ${added.playlists} liste, ${added.liked} beğeni, ${added.artists} sanatçı`);
    render();
  } catch (err) {
    toast(err.message, 'err');
  }
}

// Ayarlar ayrı bir sayfadır (kenar çubuğundaki "Ayarlar" ya da sağ üstteki çark).
function openSettings() {
  if (modalOpen()) closeModal();
  go({ name: 'settings' });
}

function viewSettings(root) {
  const card = (title, ...kids) => h('section', { class: 'set-card' }, h('h2', {}, title), ...kids);
  const toggle = (key, label, hint, onChange) => {
    const input = h('input', { type: 'checkbox', checked: !!state.settings[key] });
    input.addEventListener('change', () => { state.settings[key] = input.checked; saveState(); onChange?.(input.checked); });
    return h('label', { class: 'check' }, input, h('span', {}, label, h('small', {}, hint)));
  };

  // API anahtarı
  const key = h('input', { class: 'field', type: 'password', placeholder: 'AIza…', autocomplete: 'off', spellcheck: 'false', value: state.settings.apiKey, 'aria-label': 'API anahtarı' });
  const reveal = h('button', { class: 'btn small', type: 'button', onclick: () => {
    key.type = key.type === 'password' ? 'text' : 'password';
    reveal.textContent = key.type === 'password' ? 'Göster' : 'Gizle';
  } }, 'Göster');
  const status = h('div', { class: 'status', 'aria-live': 'polite' }, state.settings.apiKey ? 'Anahtar kayıtlı.' : 'Anahtar eklenmemiş: arama ve popüler listeler kapalı.');
  const saveKey = h('button', { class: 'btn small primary', type: 'button', onclick: async () => {
    const value = key.value.trim();
    if (value && value !== state.settings.apiKey) {
      status.className = 'status';
      status.textContent = 'Anahtar sınanıyor…';
      saveKey.disabled = true;
      try { await api.testKey(value); }
      catch (err) { status.className = 'status err'; status.textContent = err.message; saveKey.disabled = false; return; }
      saveKey.disabled = false;
    }
    await setApiKey(value);
    status.className = 'status ok';
    status.textContent = value ? 'Anahtar kaydedildi.' : 'Anahtar kaldırıldı.';
  } }, 'Kaydet');
  const consoleLink = h('button', { class: 'inline-link', type: 'button', onclick: () => openExternal('https://console.cloud.google.com/apis/library/youtube.googleapis.com') }, 'Google Cloud Console');

  const region = h('select', { class: 'field', 'aria-label': 'Bölge' },
    Object.entries(REGIONS).map(([code, name]) => h('option', { value: code, selected: code === state.settings.region }, name)));
  region.addEventListener('change', () => { state.settings.region = region.value; saveState(); toast('Bölge değişti'); });

  root.append(
    h('h1', {}, 'Ayarlar'),

    card('Tasarım',
      h('p', { class: 'note' }, 'Bir karta tıkla, uygulama hemen o tasarıma bürünür.'),
      themeGrid()),

    card('Çalma',
      toggle('autoplay', 'Otomatik çalma', 'Sıra bitince benzer şarkılarla devam et.'),
      toggle('background', 'Arka planda çal', 'Pencereyi kapatınca müzik sürer; uygulama sistem tepsisinde bekler. Tamamen kapatmak için tepsi simgesi → Çıkış.', on => window.rai?.setBackground?.(on)),
      toggle('showVideo', 'Videoyu göster', 'Kapak görseli yerine şarkının videosu oynar.', applyVideoMode)),

    card('Ses',
      h('p', { class: 'note' }, 'Ekolayzır, ortam profilleri, efektler (Slowed + Reverb, 8D, Karaoke) ve kulaklık ayarları.'),
      h('div', { class: 'set-row' }, h('button', { class: 'btn', type: 'button', onclick: openAudioPanel }, ic('eq'), 'Ses ayarlarını aç'))),

    card('Arama',
      h('label', { class: 'lbl' }, 'Bölge', region, h('small', {}, 'Popüler listeler ve arama sıralaması için.')),
      h('label', { class: 'lbl' }, 'API anahtarı', h('div', { class: 'field-row' }, key, reveal, saveKey)),
      status,
      h('details', { class: 'howto' },
        h('summary', {}, 'Anahtar nasıl alınır?'),
        h('ol', { class: 'steps' },
          h('li', {}, consoleLink, '’u aç ve bir proje oluştur.'),
          h('li', {}, h('b', {}, 'YouTube Data API v3'), '’ü etkinleştir.'),
          h('li', {}, h('b', {}, 'Kimlik bilgileri → API anahtarı oluştur'), ' de, anahtarı buraya yapıştır.'))),
      h('p', { class: 'note' }, 'Anahtar ücretsizdir ve yalnızca bu bilgisayarda saklanır. Günlük ücretsiz kota yaklaşık 100 yeni aramaya yeter; sonuçlar 24 saat önbellekte tutulur.')),

    card('Kitaplık yedeği',
      h('p', { class: 'note' }, 'Beğeniler, çalma listeleri, takip edilenler ve ses ayarları tek dosyada. API anahtarı yedeğe girmez.'),
      h('div', { class: 'set-row' },
        h('button', { class: 'btn', type: 'button', onclick: exportBackup }, 'Dışa aktar'),
        h('button', { class: 'btn', type: 'button', onclick: importBackup }, 'İçe aktar'))),

    card('Kısayollar',
      h('div', { class: 'set-row' }, h('button', { class: 'btn', type: 'button', onclick: shortcutsDialog }, ic('keyboard'), 'Klavye kısayollarını göster'))),
  );
}

// Video ya da çalma listesi bağlantısı ekleme (anahtarsız da çalışır).
function openLinkDialog(prefill = '') {
  const url = h('input', { class: 'field', type: 'url', placeholder: 'https://…', spellcheck: 'false', value: prefill });
  const name = h('input', { class: 'field', type: 'text', maxlength: '80', placeholder: 'Boş bırakırsan listenin kendi adı kullanılır' });
  const status = h('div', { class: 'status', 'aria-live': 'polite' });

  const { foot } = modal({
    title: 'Bağlantı ekle',
    body: [
      h('p', {}, 'Bir video bağlantısı hemen çalmaya başlar. Bir çalma listesi bağlantısı kitaplığına liste olarak eklenir.'),
      h('label', { class: 'lbl' }, 'Bağlantı', url),
      h('label', { class: 'lbl' }, 'Liste adı', name, h('small', {}, 'İsteğe bağlı; yalnızca çalma listesi bağlantıları için.')),
      status,
    ],
    actions: [
      { label: 'Vazgeç' },
      { label: 'Ekle', primary: true, submit: true, run: async close => {
        const link = api.parseLink(url.value);
        if (!link) {
          status.className = 'status err';
          status.textContent = 'Bağlantı tanınmadı. Adres çubuğundaki bağlantının tamamını yapıştır.';
          url.focus();
          return;
        }
        const buttons = foot.querySelectorAll('button');
        buttons.forEach(b => { b.disabled = true; });
        status.className = 'status';
        try {
          if (link.list) {
            status.textContent = 'Liste okunuyor…';
            const playlist = await importPlaylist(link.list, name.value.trim(), text => { status.textContent = text; });
            close();
            toast(`“${playlist.name}” eklendi (${playlist.tracks.length} şarkı)`);
            go({ name: 'playlist', id: playlist.id });
          } else {
            status.textContent = 'Video bilgisi alınıyor…';
            const track = await api.fetchTrack(link.video);
            close();
            P.playList([track]);
          }
        } catch (err) {
          status.className = 'status err';
          status.textContent = err.message || 'Eklenemedi.';
          buttons.forEach(b => { b.disabled = false; });
        }
      } },
    ],
  });
}

async function importPlaylist(listId, name, progress) {
  let tracks = null;
  let title = '';
  if (api.hasKey()) {
    try {
      const result = await api.playlist(listId, count => progress(`Liste okunuyor… ${count} video`));
      tracks = result.tracks;
      title = result.title;
    } catch { /* anahtar/kota sorunu: anahtarsız yola düş */ }
  }
  if (!tracks) {
    const ids = await P.readPlaylistIds(listId, $('#aux-player'));
    tracks = await api.oembedMany(ids, (done, total) => progress(`Şarkı bilgileri alınıyor… ${done} / ${total}`));
  }
  if (!tracks.length) throw new Error('Listede oynatılabilir video bulunamadı.');
  return L.createPlaylist(name || title || 'İçe aktarılan liste', tracks);
}

/* ================= Radyo, uyku zamanlayıcısı, görünüm modları ================= */

// Şarkı radyosu: şarkıya benzer parçalardan oluşan karışım.
// append: sıra bittiğinde otomatik devam (sessiz); değilse kullanıcı isteği.
let radioBusy = false;
async function startRadio(track, { append = false } = {}) {
  if (radioBusy) return;
  radioBusy = true;
  if (!append) toast('Radyo hazırlanıyor…');
  try {
    const known = new Set(append ? player.queue.map(t => t.id) : [track.id]);
    const ids = (await P.readPlaylistIds('RD' + track.id, $('#aux-player'))).filter(id => !known.has(id) && !L.isBlocked(id)).slice(0, 40);
    const tracks = await api.tracksByIds(ids);
    if (!tracks.length) throw new Error('boş');
    if (append) P.appendAndPlay(tracks);
    else if (player.current && player.current.id === track.id) { P.setUpcoming(tracks); toast(`“${track.title}” radyosu sıraya eklendi`); }
    else P.playList([track, ...tracks], 0, { shuffle: false });
  } catch {
    if (!append) toast('Bu şarkı için radyo oluşturulamadı.', 'err');
  } finally {
    radioBusy = false;
  }
}

let sleep = null; // { end: true } | { until, timer }

function setSleep(option) {
  if (sleep?.timer) clearTimeout(sleep.timer);
  player.stopAfterCurrent = false;
  sleep = null;
  if (option === 'end') {
    player.stopAfterCurrent = true;
    sleep = { end: true };
    toast('Bu şarkı bitince çalma duracak');
  } else if (option) {
    sleep = {
      until: Date.now() + option * 60000,
      timer: setTimeout(() => { sleep = null; P.pause(); updateSleepUi(); toast('Uyku zamanlayıcısı: çalma durduruldu'); }, option * 60000),
    };
    toast(`Çalma ${option} dakika sonra duracak`);
  }
  updateSleepUi();
}

function updateSleepUi() {
  const btn = $('#sleep-btn');
  btn.classList.toggle('on', !!sleep);
  btn.title = !sleep ? 'Uyku zamanlayıcısı'
    : sleep.end ? 'Uyku zamanlayıcısı: şarkı bitince'
    : `Uyku zamanlayıcısı: ${Math.max(1, Math.round((sleep.until - Date.now()) / 60000))} dk kaldı`;
  btn.setAttribute('aria-label', btn.title);
}

function sleepMenu(e) {
  e.stopPropagation();
  updateSleepUi();
  openMenu(menuPos(e, { above: true }), [
    { heading: sleep ? $('#sleep-btn').title : 'Uyku zamanlayıcısı' },
    ...[5, 15, 30, 45, 60].map(min => ({ label: `${min} dakika`, icon: 'clock', run: () => setSleep(min) })),
    { label: 'Şarkı bitince', icon: 'moon', checked: !!sleep?.end, run: () => setSleep('end') },
    sleep && 'sep',
    sleep && { label: 'Zamanlayıcıyı kapat', icon: 'x', run: () => { setSleep(null); toast('Uyku zamanlayıcısı kapatıldı'); } },
  ]);
}

function setExpanded(on) {
  $('#app').classList.toggle('expanded', on);
  const btn = $('#expand-btn');
  btn.replaceChildren(ic(on ? 'collapse' : 'expand'));
  btn.title = on ? 'Videoyu küçült' : 'Videoyu büyüt';
  btn.setAttribute('aria-label', btn.title);
}

// Kapak modu (varsayılan): video yerine şarkının kapak görseli gösterilir.
function applyVideoMode() {
  const on = !!state.settings.showVideo;
  $('#app').classList.toggle('video', on);
  if (!on) setExpanded(false);
  const btn = $('#video-btn');
  btn.classList.toggle('on', on);
  btn.title = on ? 'Videoyu gizle' : 'Videoyu göster';
  btn.setAttribute('aria-label', btn.title);
  btn.setAttribute('aria-pressed', String(on));
}

const isFull = () => $('#app').classList.contains('full');
const isMini = () => document.body.classList.contains('mini');

function updateModeButtons() {
  const full = $('#full-btn');
  full.replaceChildren(ic(isFull() ? 'collapse' : 'expand'));
  full.title = isFull() ? 'Tam ekrandan çık (Esc)' : 'Tam ekran (F11)';
  full.setAttribute('aria-label', full.title);
  full.setAttribute('aria-pressed', String(isFull()));
  const mini = $('#mini-btn');
  mini.classList.toggle('on', isMini());
  mini.title = isMini() ? 'Normal görünüme dön' : 'Mini oynatıcı';
  mini.setAttribute('aria-label', mini.title);
  mini.setAttribute('aria-pressed', String(isMini()));
}

// Tam ekran "şimdi çalıyor" görünümü.
async function setFull(on) {
  if (on && isMini()) await setMini(false);
  $('#app').classList.toggle('full', on);
  try {
    if (on) await document.documentElement.requestFullscreen();
    else if (document.fullscreenElement) await document.exitFullscreen();
  } catch { /* tam ekran reddedilirse pencere içinde büyük görünüm kalır */ }
  updateModeButtons();
}

// Mini oynatıcı: küçük, her zaman üstte duran pencere.
async function setMini(on) {
  if (!window.rai?.mini) { toast('Mini oynatıcı yalnızca masaüstü uygulamasında çalışır.'); return; }
  if (on && isFull()) await setFull(false);
  closeMenu();
  document.body.classList.toggle('mini', on);
  await window.rai.mini(on);
  updateModeButtons();
}

/* ================= Kitaplık (kenar çubuğu) ================= */

let libFilter = 'all';
const LIB_FILTERS = [['all', 'Tümü'], ['playlists', 'Listeler'], ['artists', 'Sanatçılar']];

function renderLibrary() {
  const r = route();
  document.querySelectorAll('.side-link[data-go]').forEach(btn => {
    const on = btn.dataset.go === r.name || (btn.dataset.go === 'browse' && (r.name === 'search' || r.name === 'genre'));
    btn.classList.toggle('active', on);
    if (on) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
  });
  $('#liked-count').textContent = state.liked.length ? String(state.liked.length) : '';

  const chips = $('#lib-chips');
  chips.hidden = !state.artists.length;
  if (chips.hidden) libFilter = 'all';
  chips.replaceChildren(...LIB_FILTERS.map(([id, label]) => h('button', {
    class: 'chip small' + (id === libFilter ? ' active' : ''), role: 'tab', 'aria-selected': String(id === libFilter),
    onclick: () => { libFilter = id; renderLibrary(); },
  }, label)));

  const list = $('#pl-list');
  list.replaceChildren();
  const playlists = libFilter === 'artists' ? [] : [...state.playlists].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const artists = libFilter === 'playlists' ? [] : state.artists;

  for (const p of playlists) {
    list.append(h('button', {
      class: 'pl-item' + (r.name === 'playlist' && r.id === p.id ? ' active' : ''),
      onclick: () => go({ name: 'playlist', id: p.id }),
      oncontextmenu: e => {
        e.preventDefault();
        e.stopPropagation();
        openMenu(menuPos(e), [
          { label: 'Çal', icon: 'play', run: () => P.playList(p.tracks, 0, { shuffle: false }) },
          { label: p.pinned ? 'Sabitlemeyi kaldır' : 'Başa sabitle', icon: 'pin', run: () => L.togglePin(p.id) },
          { label: 'Yeniden adlandır', icon: 'pencil', run: () => renamePlaylistDialog(p) },
          'sep',
          { label: 'Sil', icon: 'trash', danger: true, run: () => deletePlaylistDialog(p) },
        ]);
      },
    },
      h('span', { class: 'pl-cover' }, p.tracks[0] ? h('img', { src: p.tracks[0].thumb, alt: '', loading: 'lazy' }) : ic('note')),
      h('span', { class: 'grow' },
        h('div', { class: 'pl-name' }, p.name),
        h('div', { class: 'pl-sub' }, p.pinned ? ic('pin', 'pinned') : null, `Çalma listesi · ${p.tracks.length} şarkı`))));
  }
  for (const a of artists) {
    list.append(h('button', {
      class: 'pl-item' + (r.name === 'artist' && r.id === a.id ? ' active' : ''),
      onclick: () => go({ name: 'artist', id: a.id }),
      oncontextmenu: e => {
        e.preventDefault();
        e.stopPropagation();
        openMenu(menuPos(e), [{ label: 'Takibi bırak', icon: 'x', run: () => L.toggleFollow(a) }]);
      },
    },
      h('span', { class: 'pl-cover round' }, a.thumb ? h('img', { src: a.thumb, alt: '', loading: 'lazy' }) : ic('user')),
      h('span', { class: 'grow' }, h('div', { class: 'pl-name' }, a.name), h('div', { class: 'pl-sub' }, 'Sanatçı'))));
  }
  if (!list.children.length) {
    list.append(h('div', { class: 'side-empty' }, libFilter === 'artists' ? 'Takip ettiğin sanatçı yok.' : 'Henüz çalma listen yok. + ile oluştur.'));
  }
}

/* ================= Oynatma çubuğu ve sıra ================= */

const seekEl = $('#seek');
const volumeEl = $('#volume');
let seeking = false;
let lastVolume = 80;
let queueTab = 'queue';

const setFill = (input, ratio) => input.style.setProperty('--p', Math.max(0, Math.min(100, ratio * 100)) + '%');

function updateTrack() {
  const t = player.current;
  const thumb = $('#bar-thumb');
  thumb.hidden = !t;
  if (t) thumb.src = t.thumb;
  $('#bar-title').textContent = t ? t.title : 'Bir şarkı seç';
  for (const id of ['#bar-sub', '#now-sub']) {
    $(id).textContent = t ? t.channel : 'Rai Music';
    $(id).disabled = !(t && t.channelId);
  }
  const like = $('#bar-like');
  like.hidden = !t;
  like.dataset.like = t ? t.id : '';
  $('#now-meta').hidden = !t;
  $('#now-title').textContent = t ? t.title : '';
  $('#player-wrap').classList.toggle('has-track', !!t);
  const cover = $('#cover-img');
  if (t) { if (cover.dataset.id !== t.id) { cover.dataset.id = t.id; hiRes(cover, t.id); } }
  else { cover.removeAttribute('src'); delete cover.dataset.id; }
  document.title = t ? `${t.title} • Rai Music` : 'Rai Music';
  refreshLikes();
  updateState();
  updateTime();
  renderQueue();
  paintLoop();
}

function updateState() {
  const has = !!player.current;
  const playBtn = $('#btn-play');
  playBtn.replaceChildren(ic(player.playing ? 'pause' : 'play'));
  playBtn.title = player.playing ? 'Duraklat (Boşluk)' : 'Çal (Boşluk)';
  playBtn.setAttribute('aria-label', player.playing ? 'Duraklat' : 'Çal');
  for (const id of ['#btn-play', '#btn-prev', '#btn-next']) $(id).disabled = !has;
  seekEl.disabled = !has;

  const shuffle = $('#btn-shuffle');
  shuffle.classList.toggle('on', player.shuffle);
  shuffle.setAttribute('aria-pressed', String(player.shuffle));

  const repeat = $('#btn-repeat');
  repeat.classList.toggle('on', player.repeat !== 'off');
  repeat.replaceChildren(ic(player.repeat === 'one' ? 'repeatOne' : 'repeat'));
  repeat.title = { off: 'Tekrarla (Ctrl+R)', all: 'Tekrar: tüm sıra', one: 'Tekrar: bu şarkı' }[player.repeat];
  repeat.setAttribute('aria-label', repeat.title);
  repeat.setAttribute('aria-pressed', String(player.repeat !== 'off'));
  markActive();
}

function updateTime() {
  const dur = player.duration || 0;
  if (!seeking) {
    seekEl.value = dur ? Math.round((player.time / dur) * 1000) : 0;
    setFill(seekEl, dur ? player.time / dur : 0);
    $('#t-cur').textContent = fmt(player.current ? player.time : 0);
  }
  $('#t-dur').textContent = dur ? fmt(dur) : (player.current ? '–' : '0:00');
}

function updateVolumeUi() {
  const v = state.settings.volume;
  volumeEl.value = v;
  setFill(volumeEl, v / 100);
  const mute = $('#btn-mute');
  mute.replaceChildren(ic(v === 0 ? 'mute' : v < 50 ? 'volumeLow' : 'volume'));
  mute.title = v === 0 ? 'Sesi aç' : 'Sesi kapat';
  mute.setAttribute('aria-label', mute.title);
}

function changeVolume(value) {
  P.setVolume(value);
  updateVolumeUi();
}

function queueItem(t, { index, current, past, onPlay, onRemove, draggable }) {
  return h('div', {
    class: 'q-item' + (current ? ' current' : '') + (past ? ' past' : ''),
    role: 'button', tabindex: '0', dataset: { i: String(index) }, draggable: draggable ? 'true' : null,
    'aria-label': `${t.title}, ${t.channel}`, 'aria-current': current ? 'true' : null,
    onclick: e => { if (!e.target.closest('button')) onPlay(); },
    onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) onPlay(); },
    oncontextmenu: e => { e.preventDefault(); trackMenu(e, t); },
  },
    h('img', { src: t.thumb, alt: '', loading: 'lazy', draggable: 'false' }),
    h('div', { class: 'q-meta' }, h('div', { class: 'q-title' }, t.title), h('div', { class: 'q-sub' }, t.channel)),
    onRemove ? h('button', { class: 'ib round', title: 'Sıradan çıkar', 'aria-label': 'Sıradan çıkar', onclick: onRemove }, ic('x')) : null);
}

function renderQueue() {
  document.querySelectorAll('#queue-tabs .tab').forEach(tab => {
    const on = tab.dataset.tab === queueTab;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', String(on));
  });
  const root = $('#queue');
  const info = $('#queue-info');
  const clear = $('#queue-clear');
  root.replaceChildren();

  if (queueTab === 'history') {
    info.textContent = '';
    clear.hidden = true;
    $('#queue-save').hidden = true;
    if (!state.recent.length) { root.append(h('div', { class: 'q-empty' }, 'Henüz bir şey çalmadın.')); return; }
    const snapshot = state.recent.slice();
    snapshot.forEach((t, i) => root.append(queueItem(t, { index: i, onPlay: () => P.playList(snapshot, i, { shuffle: false }) })));
    return;
  }

  const q = player.queue;
  clear.hidden = q.length <= player.index + 1;
  $('#queue-save').hidden = q.length < 2;
  if (!q.length) {
    info.textContent = '';
    root.append(h('div', { class: 'q-empty' }, 'Sıra boş. Bir şarkıya tıkla; listenin kalanı sıraya girer.'));
    return;
  }
  info.textContent = `${player.index + 1} / ${q.length}` + (player.shuffle ? ' · karışık' : '');
  const from = Math.max(0, player.index - 15);
  const to = Math.min(q.length, player.index + 120);
  let currentEl = null;
  for (let i = from; i < to; i++) {
    const t = q[i];
    const current = i === player.index;
    const el = queueItem(t, {
      index: i, current, past: i < player.index && !player.shuffle, draggable: true,
      onPlay: () => P.jump(i),
      onRemove: current ? null : () => P.removeFromQueue(t.qid),
    });
    if (current) currentEl = el;
    root.append(el);
  }
  currentEl?.scrollIntoView({ block: 'nearest' });
}

/* ================= Olaylar ================= */

function submitSearch(text) {
  const q = text.trim();
  if (!q) { go({ name: 'browse' }); return; }
  if (api.parseLink(q)) { $('#search').value = ''; openLinkDialog(q); return; }
  L.addSearch(q);
  go({ name: 'search', q });
}

function bindUi() {
  document.querySelectorAll('[data-ic]').forEach(el => { el.classList.add('ic'); el.setAttribute('aria-hidden', 'true'); el.innerHTML = icon(el.dataset.ic); });

  $('#nav-back').addEventListener('click', back);
  $('#nav-fwd').addEventListener('click', fwd);
  $('#search-form').addEventListener('submit', e => { e.preventDefault(); submitSearch($('#search').value); });
  $('#settings-btn').addEventListener('click', openSettings);
  $('#keys-btn').addEventListener('click', shortcutsDialog);
  document.querySelectorAll('.side-link[data-go]').forEach(btn => btn.addEventListener('click', () => go({ name: btn.dataset.go })));
  $('#new-pl').addEventListener('click', () => nameDialog({ title: 'Yeni çalma listesi', done: name => go({ name: 'playlist', id: L.createPlaylist(name).id }) }));
  $('#import-btn').addEventListener('click', () => openLinkDialog());

  $('#btn-play').addEventListener('click', P.toggle);
  $('#btn-next').addEventListener('click', () => P.next());
  $('#btn-prev').addEventListener('click', P.prev);
  $('#btn-shuffle').addEventListener('click', P.toggleShuffle);
  $('#btn-repeat').addEventListener('click', P.cycleRepeat);
  $('#bar-like').addEventListener('click', () => L.toggleLike(player.current));
  for (const id of ['#bar-sub', '#now-sub']) {
    $(id).addEventListener('click', async () => {
      const channelId = player.current?.channelId;
      if (!channelId) return;
      if (isFull()) await setFull(false);
      if (isMini()) await setMini(false);
      go({ name: 'artist', id: channelId });
    });
  }

  $('#expand-btn').addEventListener('click', () => setExpanded(!$('#app').classList.contains('expanded')));
  $('#video-btn').addEventListener('click', () => {
    state.settings.showVideo = !state.settings.showVideo;
    saveState();
    applyVideoMode();
  });
  $('#sleep-btn').addEventListener('click', sleepMenu);
  $('#audio-btn').addEventListener('click', openAudioPanel);
  $('#mini-btn').addEventListener('click', () => setMini(!isMini()));
  $('#full-btn').addEventListener('click', () => setFull(!isFull()));
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) $('#app').classList.remove('full');
    updateModeButtons();
  });

  document.querySelectorAll('#queue-tabs .tab').forEach(tab => tab.addEventListener('click', () => { queueTab = tab.dataset.tab; renderQueue(); }));
  $('#queue-clear').addEventListener('click', () => { P.clearUpcoming(); toast('Sıradaki şarkılar temizlendi'); });
  $('#queue-save').addEventListener('click', () => {
    const tracks = player.queue.slice();
    nameDialog({ title: 'Sırayı çalma listesi olarak kaydet', label: 'Kaydet', done: name => {
      const saved = L.createPlaylist(name, tracks);
      toast(`“${saved.name}” kaydedildi (${saved.tracks.length} şarkı)`);
    } });
  });
  $('#ab-btn').addEventListener('click', toggleLoop);
  sortable($('#queue'), '.q-item', (from, to) => { if (queueTab === 'queue') P.moveInQueue(from, to); });

  seekEl.addEventListener('input', () => {
    seeking = true;
    const ratio = seekEl.value / 1000;
    setFill(seekEl, ratio);
    $('#t-cur').textContent = fmt(ratio * (player.duration || 0));
  });
  seekEl.addEventListener('change', () => {
    seeking = false;
    if (player.duration) P.seek((seekEl.value / 1000) * player.duration);
  });

  volumeEl.addEventListener('input', () => changeVolume(Number(volumeEl.value)));
  $('#btn-mute').addEventListener('click', () => {
    if (state.settings.volume > 0) { lastVolume = state.settings.volume; changeVolume(0); }
    else changeVolume(lastVolume || 80);
  });

  document.addEventListener('click', closeMenu);
  window.addEventListener('blur', closeMenu);
  window.addEventListener('resize', closeMenu);
  $('#view').addEventListener('scroll', closeMenu, { passive: true });

  document.addEventListener('keydown', e => {
    const target = e.target instanceof Element ? e.target : document.body;
    const typing = target.matches('input, textarea, select');
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (e.key === 'Escape') {
      if (menuOpen()) closeMenu();
      else if (modalOpen()) closeModal();
      else if (typing) target.blur();
      else if (isFull()) setFull(false);
      return;
    }
    if (e.key === 'F11') { e.preventDefault(); setFull(!isFull()); return; }
    if (ctrl && (key === 'k' || key === 'l')) {
      e.preventDefault();
      if (isMini() || isFull()) return;
      $('#search').focus();
      $('#search').select();
      return;
    }
    if (ctrl && e.key === '/') { e.preventDefault(); shortcutsDialog(); return; }
    if (typing || modalOpen()) return;

    if (e.code === 'Space' && !target.closest('button, [role=button], .row, .q-item')) { e.preventDefault(); P.toggle(); }
    else if (ctrl && e.key === 'ArrowRight') { e.preventDefault(); P.next(); }
    else if (ctrl && e.key === 'ArrowLeft') { e.preventDefault(); P.prev(); }
    else if (ctrl && e.key === 'ArrowUp') { e.preventDefault(); changeVolume(state.settings.volume + 10); }
    else if (ctrl && e.key === 'ArrowDown') { e.preventDefault(); changeVolume(state.settings.volume - 10); }
    else if (ctrl && key === 's') { e.preventDefault(); P.toggleShuffle(); }
    else if (ctrl && key === 'r') { e.preventDefault(); P.cycleRepeat(); }
    else if (ctrl && key === 'b') { e.preventDefault(); toggleLoop(); }
    else if (e.altKey && e.key === 'ArrowLeft') back();
    else if (e.altKey && e.key === 'ArrowRight') fwd();
  });

  // Menüde ok tuşlarıyla gezinme
  $('#menu').addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...$('#menu').querySelectorAll('button')];
    const i = items.indexOf(document.activeElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  });
}

function paintAudioButton() {
  const btn = $('#audio-btn');
  const effect = effectLabel();
  btn.classList.toggle('on', audioEnabled());
  btn.title = effect ? `Ses ayarları · ${effect}` : 'Ses ayarları (ekolayzır, efektler)';
  btn.setAttribute('aria-label', btn.title);
}

// A-B tekrar: şarkının bir bölümünü döndürür (çalışma, ezber, solo çıkarma için).
function toggleLoop() {
  const result = P.cycleLoop();
  if (result === 'a') toast('A noktası kondu. Bölümün sonunda yeniden bas.');
  else if (result === 'b') toast(`${fmt(player.loop.a)} – ${fmt(player.loop.b)} arası tekrarlanıyor`);
  else if (result === 'short') toast('Bölüm çok kısa; biraz ilerleyince yeniden bas.');
  else if (result === 'off') toast('A-B tekrar kapatıldı');
}

function paintLoop() {
  const { a, b } = player.loop;
  const btn = $('#ab-btn');
  const band = $('#ab-band');
  const dur = player.duration || 0;
  btn.disabled = !player.current;
  btn.classList.toggle('half', a != null && b == null);
  btn.classList.toggle('on', b != null);
  btn.textContent = a == null ? 'A-B' : b == null ? 'A…' : 'A-B';
  btn.setAttribute('aria-pressed', String(b != null));
  band.hidden = a == null || !dur;
  if (!band.hidden) {
    band.style.left = (a / dur) * 100 + '%';
    band.style.width = b == null ? '0' : ((b - a) / dur) * 100 + '%';
  }
}

// Sistem tepsisindeki menü ve ipucu için çalan şarkıyı ana sürece bildirir.
function reportNowPlaying() {
  const t = player.current;
  window.rai?.nowPlaying?.({ title: t ? t.title : '', artist: t ? t.channel : '', playing: player.playing });
}

P.onPlayer(type => {
  if (type === 'track') { updateTrack(); pushAudio(); reportNowPlaying(); }
  else if (type === 'state') { updateState(); updateTime(); paintLoop(); reportNowPlaying(); }
  else if (type === 'time') updateTime();
  else if (type === 'queue') renderQueue();
  else if (type === 'loop') paintLoop();
  else if (type === 'meta') { updateTime(); if (['liked', 'playlist'].includes(route().name)) render(true); }
  else if (type === 'ended') { if (state.settings.autoplay && player.current) startRadio(player.current, { append: true }); }
  else if (type === 'sleep') { sleep = null; updateSleepUi(); toast('Uyku zamanlayıcısı: çalma durduruldu'); }
  else if (type === 'error') {
    updateState();
    const text = PLAYER_ERRORS[player.error] || 'Video oynatılamadı.';
    toast(player.skipping ? `${text} Sıradakine geçiliyor…` : text, 'err');
  } else if (type === 'offline') {
    toast('Oynatıcı yüklenemedi. İnternet bağlantını kontrol edip uygulamayı yeniden aç.', 'err');
  }
});

L.onLibrary(what => {
  renderLibrary();
  refreshLikes();
  const name = route().name;
  if ((what === 'liked' && name === 'liked') || (what === 'playlists' && name === 'playlist')) render(true);
});

async function start() {
  await loadState();
  applyTheme(state.settings.theme || 'mat');
  document.body.classList.toggle('electron', !!window.rai);
  lastVolume = state.settings.volume || 80;
  bindUi();
  window.rai?.setBackground?.(state.settings.background !== false);
  P.initPlayer();
  initAudio(paintAudioButton);
  paintAudioButton();
  applyVideoMode();
  updateModeButtons();
  updateSleepUi();
  updateVolumeUi();
  updateTrack();
  render();
  // İlk açılış: tasarım paketi henüz seçilmediyse sor.
  if (!state.settings.theme) openThemePicker({ first: true });
  window.rai?.onMedia(cmd => {
    if (cmd === 'toggle') P.toggle();
    else if (cmd === 'next') P.next();
    else if (cmd === 'prev') P.prev();
  });
}

start();
