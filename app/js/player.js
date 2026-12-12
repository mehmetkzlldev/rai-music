// Oynatma: gömülü IFrame oynatıcısı + uygulamanın kendi sırası.
import { state, saveState } from './store.js';
import { bare, countPlay, addListen } from './library.js';

const TICK = 250; // ms: süre göstergesi, A-B tekrar denetimi ve dinleme süresi sayacı

const listeners = new Set();
const played = new Set();   // karışık çalmada bu turda çalınan sıra öğeleri (qid)
const history = [];         // "önceki" için geçmiş (qid)

let yt = null;
let apiReady = false;
let ytReady = false;
let wantId = null;
let uid = 0;
let errorStreak = 0;
let skipTimer = 0;
let auxBusy = false;

export const player = {
  queue: [],
  index: -1,
  shuffle: false,
  repeat: 'off',            // 'off' | 'all' | 'one'
  playing: false,
  buffering: false,
  time: 0,
  duration: 0,
  error: null,
  skipping: false,
  offline: false,
  stopAfterCurrent: false,  // uyku zamanlayıcısı: "şarkı bitince dur"
  loop: { a: null, b: null }, // A-B tekrar: şarkının a–b saniyeleri arası döner
  get current() { return this.queue[this.index] || null; },
};

export function onPlayer(fn) { listeners.add(fn); }
function emit(type) { for (const fn of listeners) fn(type); }

const entry = t => ({ ...bare(t), qid: ++uid });

export function initPlayer() {
  window.onYouTubeIframeAPIReady = () => {
    apiReady = true;
    if (wantId) loadVideo(wantId);
  };
  const script = document.createElement('script');
  script.src = 'https://www.youtube.com/iframe_api';
  script.onerror = () => { player.offline = true; emit('offline'); };
  document.head.append(script);
  setInterval(tick, TICK);
}

function loadVideo(id) {
  wantId = id;
  if (!apiReady) return;
  if (!yt) {
    yt = new YT.Player('yt-player', {
      width: '100%',
      height: '100%',
      videoId: id,
      // controls: 0 → oynatıcının kendi kontrol çubuğu gizlenir; oynatma uygulamanın
      // alt çubuğundan yönetilir. Kapak modunda oynatıcının üstü kapak görseliyle örtülür
      // (kullanıcı tercihi; gömülü oynatıcının kullanım şartlarına aykırıdır).
      playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, rel: 0, playsinline: 1, origin: location.origin },
      events: {
        onReady: () => {
          ytReady = true;
          yt.setVolume(state.settings.volume);
          if (wantId && wantId !== id) yt.loadVideoById(wantId);
          else yt.playVideo();
        },
        onStateChange,
        onError,
      },
    });
  } else if (ytReady) {
    yt.loadVideoById(id);
  }
}

function onStateChange(e) {
  const s = e.data;
  if (s === 1) {                       // çalıyor
    player.playing = true;
    player.buffering = false;
    player.error = null;
    errorStreak = 0;
    const d = yt.getDuration();
    if (d) { player.duration = d; learnDuration(player.current, Math.floor(d)); }
  } else if (s === 2) {                // duraklatıldı
    player.playing = false;
    player.buffering = false;
  } else if (s === 3) {                // arabelleğe alıyor
    player.buffering = true;
  } else if (s === 0) {                // bitti
    if (player.loop.b != null) { yt.seekTo(player.loop.a, true); yt.playVideo(); return; }
    if (player.stopAfterCurrent) {
      player.stopAfterCurrent = false;
      player.playing = false;
      emit('state');
      emit('sleep');
      return;
    }
    if (player.repeat === 'one') { yt.seekTo(0, true); yt.playVideo(); return; }
    player.playing = false;
    if (nextIndex() !== -1) { next(true); return; }
    emit('state');
    emit('ended');                     // sıra bitti: uygulama otomatik radyo başlatabilir
    return;
  }
  emit('state');
}

function onError(e) {
  player.error = e.data;
  player.playing = false;
  player.buffering = false;
  errorStreak++;
  clearTimeout(skipTimer);
  // Oynatılamayan videoyu atla; art arda hatalarda sonsuz döngüye girme.
  player.skipping = errorStreak <= 3 && nextIndex() !== -1;
  emit('error');
  if (player.skipping) skipTimer = setTimeout(() => next(true), 2200);
  else emit('state');
}

// Süresi bilinmeyen (anahtarsız eklenen) şarkıların süresini oynatıcıdan öğren.
function learnDuration(track, seconds) {
  if (!track || track.duration || !seconds) return;
  track.duration = seconds;
  const lists = [state.liked, state.recent, ...state.playlists.map(p => p.tracks)];
  for (const list of lists) for (const t of list) if (t.id === track.id && !t.duration) t.duration = seconds;
  saveState();
  emit('meta');
}

function tick() {
  // Yeni şarkı yüklenirken (buffering) önceki şarkının süresi okunmasın.
  if (!ytReady || !player.current || !player.playing || player.buffering) return;
  player.time = yt.getCurrentTime() || 0;
  player.duration = yt.getDuration() || player.duration;

  const { a, b } = player.loop;
  if (b != null && player.time >= b) { yt.seekTo(a, true); player.time = a; }

  // Dinleme süresi: 5 saniyede bir istatistiğe işlenir, yarım dakikada bir diske yazılır.
  listened += TICK / 1000;
  if (listened >= 5) {
    addListen(listened, player.current);
    listened = 0;
    if (++unsaved >= 6) { unsaved = 0; saveState(); }
  }
  emit('time');
}

let listened = 0;
let unsaved = 0;

// A-B tekrar: ilk çağrı A noktasını, ikincisi B noktasını koyar, üçüncüsü kaldırır.
export function cycleLoop() {
  if (!player.current || !ytReady) return 'none';
  const loop = player.loop;
  const now = yt.getCurrentTime() || 0;
  if (loop.a == null) { loop.a = now; emit('loop'); return 'a'; }
  if (loop.b == null) {
    if (now - loop.a < 1) return 'short';
    loop.b = now;
    yt.seekTo(loop.a, true);
    emit('loop');
    return 'b';
  }
  loop.a = loop.b = null;
  emit('loop');
  return 'off';
}

function nextIndex() {
  const n = player.queue.length;
  if (!n) return -1;
  if (player.shuffle) {
    let rest = player.queue.map((_, i) => i).filter(i => i !== player.index && !played.has(player.queue[i].qid));
    if (!rest.length) {
      if (player.repeat !== 'all' || n < 2) return player.repeat === 'all' ? player.index : -1;
      played.clear();
      rest = player.queue.map((_, i) => i).filter(i => i !== player.index);
    }
    return rest[Math.floor(Math.random() * rest.length)];
  }
  if (player.index + 1 < n) return player.index + 1;
  return player.repeat === 'all' ? 0 : -1;
}

function playAt(i, fromHistory = false) {
  if (i < 0 || i >= player.queue.length) return;
  clearTimeout(skipTimer);
  if (!fromHistory && player.current) history.push(player.current.qid);
  if (history.length > 200) history.shift();
  player.index = i;
  const track = player.current;
  played.add(track.qid);
  player.time = 0;
  player.duration = track.duration || 0;
  player.error = null;
  player.buffering = true;
  player.loop.a = player.loop.b = null; // A-B tekrar şarkıya özeldir
  loadVideo(track.id);
  state.recent = [bare(track), ...state.recent.filter(r => r.id !== track.id)].slice(0, 50);
  countPlay(track);
  emit('track');
}

export function playList(tracks, start = 0, opts = {}) {
  if (!tracks.length) return;
  errorStreak = 0;
  played.clear();
  history.length = 0;
  player.queue = tracks.map(entry);
  player.index = -1;
  if (opts.shuffle != null) player.shuffle = opts.shuffle;
  playAt(Math.min(Math.max(start, 0), tracks.length - 1));
}

export function jump(i) {
  errorStreak = 0;
  playAt(i);
}

export function next(auto = false) {
  if (!auto) errorStreak = 0;
  const i = nextIndex();
  if (i !== -1) playAt(i);
  else if (!auto) emit('ended');       // elle "sonraki": sıra bittiyse radyo devreye girebilir
}

export function prev() {
  errorStreak = 0;
  if (!player.current) return;
  if (player.time > 3) { seek(0); return; }
  while (history.length) {
    const qid = history.pop();
    const i = player.queue.findIndex(t => t.qid === qid);
    if (i !== -1) { playAt(i, true); return; }
  }
  if (player.index > 0) playAt(player.index - 1, true);
  else seek(0);
}

export function toggle() {
  if (!player.current || !ytReady) return;
  if (player.playing) yt.pauseVideo();
  else yt.playVideo();
}

export function pause() {
  if (ytReady && player.playing) yt.pauseVideo();
}

export function seek(seconds) {
  if (!ytReady || !player.current) return;
  yt.seekTo(seconds, true);
  player.time = seconds;
  emit('time');
}

export function setVolume(volume) {
  state.settings.volume = Math.max(0, Math.min(100, Math.round(volume)));
  saveState();
  if (ytReady) { yt.unMute(); yt.setVolume(state.settings.volume); }
}

/* Sıra düzenleme */

export function addToQueue(track) {
  if (!player.current) { playList([track]); return; }
  player.queue.push(entry(track));
  emit('queue');
}

export function playNext(track) {
  if (!player.current) { playList([track]); return; }
  player.queue.splice(player.index + 1, 0, entry(track));
  emit('queue');
}

export function removeFromQueue(qid) {
  const i = player.queue.findIndex(t => t.qid === qid);
  if (i === -1 || i === player.index) return;
  player.queue.splice(i, 1);
  if (i < player.index) player.index--;
  emit('queue');
}

export function moveInQueue(from, to) {
  if (from === to || from < 0 || from >= player.queue.length) return;
  const current = player.current;
  const [item] = player.queue.splice(from, 1);
  player.queue.splice(Math.max(0, Math.min(to, player.queue.length)), 0, item);
  player.index = current ? player.queue.indexOf(current) : -1;
  emit('queue');
}

// Çalan şarkıdan sonrasını siler.
export function clearUpcoming() {
  player.queue.splice(player.index + 1);
  emit('queue');
}

// Çalan şarkıdan sonrasını verilen şarkılarla değiştirir.
export function setUpcoming(tracks) {
  player.queue.splice(player.index + 1);
  player.queue.push(...tracks.map(entry));
  emit('queue');
}

// Sıranın sonuna ekler ve eklenen ilk şarkıdan çalmaya devam eder.
export function appendAndPlay(tracks) {
  if (!tracks.length) return;
  const start = player.queue.length;
  player.queue.push(...tracks.map(entry));
  playAt(start);
}

export function toggleShuffle() {
  player.shuffle = !player.shuffle;
  played.clear();
  if (player.current) played.add(player.current.qid);
  emit('state');
  emit('queue');
}

export function cycleRepeat() {
  player.repeat = { off: 'all', all: 'one', one: 'off' }[player.repeat];
  emit('state');
}

// Bir listenin video kimliklerini, yardımcı bir oynatıcıya listeyi yükleterek okur
// (API anahtarı gerektirmez; en fazla 200 kimlik). Şarkı radyosu ("RD" + video kimliği)
// ve anahtarsız liste içe aktarma bunu kullanır. `mount`: yardımcı oynatıcının yeri.
export function readPlaylistIds(listId, mount) {
  return new Promise((resolve, reject) => {
    if (!apiReady) { reject(new Error('Oynatıcı yüklenemedi. İnternet bağlantını kontrol et.')); return; }
    if (auxBusy) { reject(new Error('Başka bir liste okunuyor. Birazdan yeniden dene.')); return; }
    auxBusy = true;
    const host = document.createElement('div');
    mount.replaceChildren(host);
    let poll = 0;
    let settled = false;
    const finish = (err, ids) => {
      if (settled) return;
      settled = true;
      auxBusy = false;
      clearInterval(poll);
      clearTimeout(giveUp);
      try { temp.destroy(); } catch { /* zaten kaldırılmış */ }
      mount.replaceChildren();
      if (err) reject(err); else resolve(ids);
    };
    const fail = () => finish(new Error('Liste okunamadı. Liste gizli olabilir ya da bağlantı hatalı.'));
    const giveUp = setTimeout(fail, 15000);
    const temp = new YT.Player(host, {
      width: 320,
      height: 200,
      playerVars: { listType: 'playlist', list: listId, origin: location.origin },
      events: {
        onReady: () => {
          temp.mute();
          let tries = 0;
          poll = setInterval(() => {
            const ids = temp.getPlaylist?.();
            if (ids && ids.length) finish(null, [...ids]);
            else if (++tries > 30) fail();
          }, 300);
        },
        onError: fail,
      },
    });
  });
}
