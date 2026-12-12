'use strict';
const { contextBridge, ipcRenderer, webFrame } = require('electron');

if (window.top === window) {
  // Ana çerçeve: uygulamanın kendi arayüzü.
  contextBridge.exposeInMainWorld('rai', {
    loadState: () => ipcRenderer.invoke('state:load'),
    saveState: raw => ipcRenderer.invoke('state:save', raw),
    getKey: () => ipcRenderer.invoke('key:get'),
    setKey: key => ipcRenderer.invoke('key:set', key),
    oembed: id => ipcRenderer.invoke('oembed', id),
    open: url => ipcRenderer.invoke('open', url),
    mini: on => ipcRenderer.invoke('window:mini', !!on),
    nowPlaying: info => ipcRenderer.send('player:now', info),
    setChrome: colors => ipcRenderer.send('theme:chrome', colors),
    setBackground: on => ipcRenderer.send('settings:background', !!on),
    exportBackup: raw => ipcRenderer.invoke('backup:export', raw),
    importBackup: () => ipcRenderer.invoke('backup:import'),
    onMedia: fn => { ipcRenderer.on('media', (_event, cmd) => fn(cmd)); },
  });
} else if (/(^|\.)youtube(-nocookie)?\.com$/.test(location.hostname)) {
  // Oynatıcı çerçevesi: uygulama API'si verilmez; yalnızca reklam ayıklayıcı kurulur.
  // Oynatıcının aldığı yanıtlardaki reklam alanları, oynatıcı onları okumadan silinir.
  const pruneAds = () => {
    const AD_KEYS = ['adPlacements', 'adSlots', 'playerAds', 'adBreakHeartbeatParams'];
    const strip = value => {
      if (value && typeof value === 'object') {
        for (const key of AD_KEYS) if (key in value) delete value[key];
        if (value.playerResponse && typeof value.playerResponse === 'object') strip(value.playerResponse);
      }
      return value;
    };
    const parse = JSON.parse;
    JSON.parse = function (text, reviver) { return strip(parse.call(this, text, reviver)); };
    const json = Response.prototype.json;
    Response.prototype.json = function () { return json.call(this).then(strip); };
  };

  // Ses motoru: oynatıcının <video> öğesini Web Audio zincirinden geçirir.
  //   kaynak → ön kazanç → 10 bantlı ekolayzır → crossfeed → stereo genişliği → denge
  //   → sıkıştırıcı (ses düzeyi dengeleme) → telafi kazancı → sınırlayıcı → analizör → çıkış
  // Ayarlar üst pencereden postMessage ile gelir; ses işleme ilk kez açılana kadar ses yoluna
  // dokunulmaz, ses bağlamı çalışır duruma geçmeden de yönlendirme yapılmaz.
  const audioEngine = () => {
    const FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
    const NEUTRAL = { threshold: 0, knee: 0, ratio: 1, attack: 0.003, release: 0.25, makeup: 0 };
    const wired = new WeakSet();
    let ctx = null;
    let n = null;
    let config = null;
    let spectrumTimer = 0;

    const tell = msg => { try { window.parent.postMessage({ rai: 'audio', ...msg }, '*'); } catch { /* üst pencere yok */ } };
    const gainOf = db => Math.pow(10, db / 20);

    function build() {
      ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
      const gain = (value = 1) => { const g = ctx.createGain(); g.gain.value = value; return g; };

      const pre = gain();
      pre.channelCount = 2;                 // mono kaynak da iki kanala açılır
      pre.channelCountMode = 'explicit';
      pre.channelInterpretation = 'speakers';

      const bands = FREQS.map((freq, i) => {
        const b = ctx.createBiquadFilter();
        b.type = i === 0 ? 'lowshelf' : i === FREQS.length - 1 ? 'highshelf' : 'peaking';
        b.frequency.value = i === 0 ? 45 : i === FREQS.length - 1 ? 11000 : freq;
        b.Q.value = 1.41;                   // bir oktav aralıklı bantlar
        return b;
      });

      // Crossfeed: karşı kanalın gecikmeli, alçak geçiren bir kopyası eklenir.
      const split = ctx.createChannelSplitter(2);
      const merge = ctx.createChannelMerger(2);
      const direct = [gain(), gain()];
      const cross = [0, 1].map(() => {
        const delay = ctx.createDelay(0.01);
        delay.delayTime.value = 0.0003;
        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = 700;
        lowpass.Q.value = 0.5;
        const out = gain(0);
        delay.connect(lowpass);
        lowpass.connect(out);
        return { input: delay, out };
      });

      // Stereo genişliği: orta/yan matrisi (ll, rr = (1+w)/2; lr, rl = (1−w)/2).
      const split2 = ctx.createChannelSplitter(2);
      const merge2 = ctx.createChannelMerger(2);
      const mix = { ll: gain(), rr: gain(), lr: gain(0), rl: gain(0) };

      const pan = ctx.createStereoPanner();
      const comp = ctx.createDynamicsCompressor();
      const makeup = gain();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.5;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.08;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.78;

      let node = pre;
      for (const b of bands) { node.connect(b); node = b; }
      node.connect(split);
      split.connect(direct[0], 0);
      split.connect(direct[1], 1);
      direct[0].connect(merge, 0, 0);
      direct[1].connect(merge, 0, 1);
      split.connect(cross[0].input, 0);     // sol → sağ
      cross[0].out.connect(merge, 0, 1);
      split.connect(cross[1].input, 1);     // sağ → sol
      cross[1].out.connect(merge, 0, 0);

      merge.connect(split2);
      split2.connect(mix.ll, 0);
      split2.connect(mix.lr, 0);
      split2.connect(mix.rl, 1);
      split2.connect(mix.rr, 1);
      mix.ll.connect(merge2, 0, 0);
      mix.rl.connect(merge2, 0, 0);
      mix.lr.connect(merge2, 0, 1);
      mix.rr.connect(merge2, 0, 1);

      // Yankı: üretilmiş bir oda tepkisiyle (azalan gürültü) konvolüsyon; ıslak sinyal kuruya eklenir.
      const reverb = ctx.createConvolver();
      const length = Math.floor(ctx.sampleRate * 2.8);
      const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.8);
      }
      reverb.buffer = impulse;
      const wet = gain(0);

      // 8D: çok yavaş bir osilatör sesi sol-sağ arasında döndürür.
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.11;
      const lfoDepth = gain(0);
      lfo.connect(lfoDepth);
      lfoDepth.connect(pan.pan);
      lfo.start();

      merge2.connect(pan);
      merge2.connect(reverb);
      reverb.connect(wet);
      wet.connect(pan);
      pan.connect(comp);
      comp.connect(makeup);
      makeup.connect(limiter);
      limiter.connect(analyser);
      analyser.connect(ctx.destination);

      n = { pre, bands, direct, cross, mix, pan, comp, makeup, analyser, wet, lfoDepth };
    }

    // Çalma hızı doğrudan <video> öğesine uygulanır (oynatıcının kendi hız adımları 0,25'liktir).
    // preservesPitch kapalıyken ton da hızla birlikte değişir ("slowed" / "sped up" tınısı).
    const rateWired = new WeakSet();
    let rateFixes = 0;
    function applyRate() {
      const video = document.querySelector('video');
      if (!video || !config) return;
      const on = !!config.enabled;
      const rate = on ? Math.max(0.5, Math.min(1.5, Number(config.rate) || 1)) : 1;
      const lock = on ? config.pitchLock !== false : true;
      if ('preservesPitch' in video && video.preservesPitch !== lock) video.preservesPitch = lock;
      if (Math.abs(video.playbackRate - rate) > 0.001) video.playbackRate = rate;
      if (!rateWired.has(video)) {
        rateWired.add(video);
        // Oynatıcı yeni şarkıda hızı sıfırlarsa hemen geri uygula (sonsuz çekişmeye girmeden).
        const again = () => { if (rateFixes < 30) { rateFixes++; applyRate(); } };
        video.addEventListener('ratechange', again);
        video.addEventListener('loadeddata', again);
        setInterval(() => { rateFixes = 0; }, 5000);
      }
    }

    function apply() {
      if (!n || !config) return;
      const now = ctx.currentTime;
      const set = (param, value) => param.setTargetAtTime(value, now, 0.04); // tıklamasız, yumuşak geçiş
      const on = !!config.enabled;

      set(n.pre.gain, on ? gainOf(config.preamp || 0) : 1);
      n.bands.forEach((b, i) => set(b.gain, on ? Number(config.bands?.[i]) || 0 : 0));

      const feed = on ? Math.max(0, Math.min(1, config.crossfeed || 0)) : 0;
      n.direct.forEach(g => set(g.gain, 1 - 0.2 * feed));
      n.cross.forEach(c => set(c.out.gain, 0.42 * feed));

      // Orta (m) ve yan (w) bileşen katsayıları. Karaoke: orta kanal (çoğunlukla vokal) çıkarılır.
      const karaoke = on && !!config.karaoke;
      const m = karaoke ? 0 : 1;
      const w = !on ? 1 : karaoke ? 1.4 : config.mono ? 0 : Math.max(0, Math.min(2, config.width ?? 1));
      set(n.mix.ll.gain, (m + w) / 2);
      set(n.mix.rr.gain, (m + w) / 2);
      set(n.mix.lr.gain, (m - w) / 2);
      set(n.mix.rl.gain, (m - w) / 2);

      set(n.pan.pan, on ? Math.max(-1, Math.min(1, config.balance || 0)) : 0);
      set(n.wet.gain, on ? Math.max(0, Math.min(1, Number(config.reverb) || 0)) * 0.55 : 0);
      set(n.lfoDepth.gain, on && config.eightD ? 0.85 : 0);

      const c = (on && config.comp) || NEUTRAL;
      set(n.comp.threshold, c.threshold);
      set(n.comp.knee, c.knee);
      set(n.comp.ratio, c.ratio);
      n.comp.attack.value = c.attack;
      n.comp.release.value = c.release;
      set(n.makeup.gain, gainOf(c.makeup || 0));

      spectrum(!!config.spectrum);
    }

    function spectrum(on) {
      if (on && !spectrumTimer && n) {
        const data = new Uint8Array(n.analyser.frequencyBinCount);
        const BARS = 40;
        spectrumTimer = setInterval(() => {
          n.analyser.getByteFrequencyData(data);
          const nyquist = ctx.sampleRate / 2;
          const bars = [];
          for (let i = 0; i < BARS; i++) {
            const lo = 28 * Math.pow(17000 / 28, i / BARS);
            const hi = 28 * Math.pow(17000 / 28, (i + 1) / BARS);
            const a = Math.floor((lo / nyquist) * data.length);
            const b = Math.max(a + 1, Math.ceil((hi / nyquist) * data.length));
            let peak = 0;
            for (let k = a; k < b && k < data.length; k++) if (data[k] > peak) peak = data[k];
            bars.push(peak);
          }
          tell({ type: 'spectrum', bars });
        }, 66);
      } else if (!on && spectrumTimer) {
        clearInterval(spectrumTimer);
        spectrumTimer = 0;
      }
    }

    function attach() {
      if (!config || (!config.enabled && !n)) return;   // hiç açılmadıysa ses yoluna dokunma
      const video = document.querySelector('video');
      if (!video || wired.has(video)) return;
      try {
        if (!ctx) build();
        if (ctx.state !== 'running') { ctx.resume().catch(() => {}); return; } // çalışınca yeniden denenir
        ctx.createMediaElementSource(video).connect(n.pre);
        wired.add(video);
        video.addEventListener('play', () => { if (ctx.state !== 'running') ctx.resume().catch(() => {}); });
        apply();
        tell({ type: 'state', active: true });
      } catch (err) {
        tell({ type: 'state', active: false, error: String((err && err.message) || err) });
      }
    }

    window.addEventListener('message', e => {
      if (e.source !== window.parent) return;
      const d = e.data;
      if (!d || typeof d !== 'object' || d.rai !== 'audio-config' || !d.config) return;
      config = d.config;
      attach();
      apply();
      applyRate();
      const video = document.querySelector('video');
      if (n) tell({ type: 'state', active: video ? wired.has(video) : false, rate: video ? video.playbackRate : 1 });
    });
    setInterval(() => { attach(); applyRate(); }, 700);
    tell({ type: 'ready' });
  };

  const inject = func => {
    try {
      if (contextBridge.executeInMainWorld) contextBridge.executeInMainWorld({ func });
      else webFrame.executeJavaScript(`(${func})()`);
    } catch { /* kurulamazsa oynatma yine çalışır */ }
  };
  if (process.env.RAI_ADBLOCK !== '0') inject(pruneAds);
  inject(audioEngine);
}
