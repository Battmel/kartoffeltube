// Videoplayer: ein gemeinsames Gerüst für YouTube (IFrame API) und TikTok (Embed Player).
// Zustände wie bei YouTube: -1 nicht gestartet, 0 Ende, 1 läuft, 2 pausiert, 3 lädt, 5 bereit.
class YouTubeView {
  constructor(box, cb) {
    this.box = box; this.cb = cb; this.ready = false;
    YouTubeView.api ??= new Promise(done => {
      window.onYouTubeIframeAPIReady = done;
      document.head.append(el('script', { src: 'https://www.youtube.com/iframe_api' }));
    });
    YouTubeView.api.then(() => {
      const slot = el('div');
      box.append(slot);
      this.p = new YT.Player(slot, {
        width: '100%', height: '100%',
        playerVars: { controls: Player.native ? 1 : 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, iv_load_policy: 3, origin: location.origin },
        events: {
          onReady: () => { this.ready = true; if (this.want) this.load(...this.want); cb.ready(); },
          onStateChange: e => { if (e.data === 1) this.noCaptions(); cb.state(e.data); },
          onApiChange: () => this.noCaptions(),
          onError: e => cb.error(e.data),
        },
      });
    });
  }
  load(id, pos, playing) {
    this.want = [id, pos, playing];
    if (this.ready) this.p[playing ? 'loadVideoById' : 'cueVideoById']({ videoId: id, startSeconds: Math.max(0, pos) });
  }
  // Untertitel aus, auch wenn sie im YouTube-Konto als Standard eingeschaltet sind.
  // YouTube kann sie nachträglich wieder laden, deshalb wird beim Abspielen regelmäßig nachgefasst.
  noCaptions() {
    this.capAt = Date.now();
    if (!this.p.getOptions?.()?.includes('captions')) return;
    this.p.setOption('captions', 'track', {});
    this.p.unloadModule('captions');
  }
  tick() { if (this.ready && this.p.getPlayerState() === 1 && Date.now() - (this.capAt || 0) > 2000) this.noCaptions(); }
  state() { return this.ready ? this.p.getPlayerState() : -1; }
  time() { return this.ready ? num(this.p.getCurrentTime()) : 0; }
  dur() { return this.ready ? num(this.p.getDuration()) : 0; }
  live() { return this.ready && !!this.p.getVideoData?.()?.isLive; }
  play() { this.p.playVideo(); }
  pause() { this.p.pauseVideo(); }
  seek(t) { this.p.seekTo(t, true); }
  volume(v) { if (this.ready) { this.p.setVolume(v); v ? this.p.unMute() : this.p.mute(); } }
  stop() { this.want = null; if (this.ready) this.p.stopVideo(); }
}

class TikTokView {
  constructor(box, cb) {
    this.box = box; this.cb = cb; this.reset();
    window.addEventListener('message', e => {
      if (!this.frame || e.source !== this.frame.contentWindow || e.origin !== 'https://www.tiktok.com') return;
      const m = e.data;
      if (!m || !m['x-tiktok-player']) return;
      if (m.type === 'onPlayerReady') { this.ready = true; cb.ready(); }
      if (m.type === 'onStateChange') { this.st = m.value; cb.state(m.value); }
      if (m.type === 'onCurrentTime') { this.t = num(m.value?.currentTime); this.d = num(m.value?.duration); this.tAt = Date.now(); }
      if (m.type === 'onPlayerError' || m.type === 'onError') cb.error(m.value?.errorCode ?? m.value);
    });
  }
  reset() { this.ready = false; this.st = -1; this.t = this.d = 0; this.tAt = Date.now(); }
  send(type, value) { this.frame?.contentWindow?.postMessage({ 'x-tiktok-player': true, type, value }, 'https://www.tiktok.com'); }
  load(id, pos, playing) {
    this.reset();
    this.frame = el('iframe', {
      src: `https://www.tiktok.com/player/v1/${id}?autoplay=${playing ? 1 : 0}&loop=0&rel=0&progress_bar=0&timestamp=0&fullscreen_button=0&description=0&music_info=0`,
      allow: 'autoplay; encrypted-media; fullscreen', title: 'TikTok-Video',
    });
    this.box.replaceChildren(this.frame);
  }
  state() { return this.st; }
  time() { return this.st === 1 ? this.t + Math.min(1, (Date.now() - this.tAt) / 1000) : this.t; }
  dur() { return this.d; }
  live() { return false; }
  play() { this.send('play'); }
  pause() { this.send('pause'); }
  seek(t) { this.send('seekTo', t); this.t = t; this.tAt = Date.now(); }
  volume(v) { this.send(v ? 'unMute' : 'mute'); this.send('changeVolume', v); }
  stop() { this.box.replaceChildren(); this.frame = null; this.reset(); }
}

const Player = {
  views: {}, view: null, key: null, quietUntil: 0, lastSeek: 0, wantSince: 0,
  vol: store.get('vol', 60), muted: false, native: store.get('native', false), sample: null,

  get(src) {
    return (this.views[src] ??= new (src === 'yt' ? YouTubeView : TikTokView)($(src + 'Box'), {
      ready: () => { if (this.view === this.views[src]) { this.applyVolume(); this.quiet(); this.sync(); } },
      state: st => { if (this.view === this.views[src]) this.changed(st); },
      error: code => { if (this.view === this.views[src]) this.failed(code); },
    }));
  },
  quiet(ms = 1200) { this.quietUntil = Date.now() + ms; },

  // Vom Raumzustand auf den Player übertragen.
  apply() {
    const v = S?.video;
    if (v?.key !== this.key) {
      this.key = v?.key;
      this.view?.stop();
      this.view = null;
      this.broken = false;
      $('playerError').hidden = $('unblock').hidden = true;
      for (const s of ['yt', 'tt']) $(s + 'Box').hidden = v?.src !== s;
      if (v) {
        this.view = this.get(v.src);
        this.quiet(2500);
        this.wantSince = Date.now();
        this.view.load(v.id, videoPos(v), v.playing);
        this.applyVolume();
      }
    }
    $('emptyBox').hidden = !!v;
    this.sync();
  },

  sync() {
    const v = S?.video, p = this.view;
    if (!v || !p?.ready || this.broken) return;
    p.tick?.();
    if (Date.now() < this.holdUntil) return; // eigener Klick ist noch unterwegs
    const st = p.state(), want = videoPos(v);
    if (this.jumped(p, st)) { this.user('seek', p.time()); return; }
    if (st === 0 && (v.playing || want >= p.dur() - 1.5)) {
      if (v.playing && want < p.dur() - 3 && !p.live()) { this.quiet(); p.seek(want); p.play(); }
      return;
    }
    if (v.playing && st !== 1 && st !== 3) {
      if (Date.now() - (this.lastPlay || 0) > 1500) { this.lastPlay = Date.now(); this.quiet(); p.play(); }
    } else if (!v.playing && (st === 1 || (st === 3 && this.ran))) { this.quiet(); p.pause(); }
    // Laden bei Pause nur stoppen, wenn vorher abgespielt wurde. Sonst hat gerade jemand auf Play geklickt.
    this.ran = v.playing;
    if (v.playing && st === 1) this.wantSince = Date.now();
    if (!v.playing) this.wantSince = Date.now();
    // Browser blockiert das automatische Abspielen: ein Klick genügt.
    $('unblock').hidden = !(v.playing && st !== 1 && st !== 3 && Date.now() - this.wantSince > 5000);

    if (p.live() || st === -1 || st === 5 || st === 3) return;
    const diff = Math.abs(p.time() - want);
    if (diff > (v.playing ? 1 : .6) && Date.now() - this.lastSeek > (v.playing ? 4000 : 800) && (!p.dur() || want < p.dur())) {
      this.lastSeek = Date.now();
      this.quiet();
      p.seek(want);
      if (!v.playing) p.pause();
    }
  },

  // Mit YouTube-Steuerung kann man direkt im Video spulen. YouTube meldet das nicht,
  // deshalb werden Sprünge erkannt, die nicht von uns kommen. Laden zählt nicht als Sprung.
  jumped(p, st) {
    if (!this.native || p !== this.views.yt || p.live() || (st !== 1 && st !== 2)) return false;
    const now = Date.now(), last = this.sample, cur = { t: p.time(), d: p.dur(), at: now, key: this.key };
    this.sample = cur;
    if (!last || last.key !== cur.key || last.d !== cur.d || now < this.quietUntil || !UI.may() || S.wheel) return false;
    return cur.t < last.t - 1 || cur.t > last.t + (now - last.at) / 1000 + 1.5;
  },
  setNative(on) {
    this.native = on;
    store.set('native', on);
    if (this.views.yt) { // Player neu bauen, YouTube kann das nicht im laufenden Betrieb umschalten
      if (this.view === this.views.yt) this.view = null;
      this.views.yt.p?.destroy();
      delete this.views.yt;
      $('ytBox').replaceChildren();
      this.key = null;
    }
    this.apply();
  },
  seekBy(sec) {
    const v = S?.video, d = this.view?.dur();
    if (v && UI.may()) this.user('seek', clamp(videoPos(v) + sec, 0, d ? d - 1 : 1e6));
  },

  // Meldung vom Player: Hat jemand direkt ins Video geklickt?
  changed(st) {
    const v = S?.video;
    if (!v) return;
    if (st === 0) { if (v.playing) Net.act('ended', { key: v.key }); return; }
    if (st === 1) {
      $('unblock').hidden = true;
      if (this.broken) { this.broken = false; $('playerError').hidden = true; this.quiet(); } // läuft doch
    }
    if (Date.now() < this.quietUntil || !UI.may() || S.wheel) return;
    if (st === 2 && v.playing && this.view.time() < this.view.dur() - 1) {
      // Beim Spulen meldet YouTube kurz "pausiert". Erst abwarten, ob es dabei bleibt.
      const view = this.view;
      this.holdUntil = Date.now() + 600;
      setTimeout(() => {
        if (this.view === view && view.state() === 2 && S?.video?.key === v.key && S.video.playing) this.user('pause', view.time());
      }, 400);
    }
    if (st === 1 && !v.playing) this.user('play', this.view.time());
  },
  failed(code) {
    const v = S?.video;
    if (!v) return;
    console.warn('Player-Fehler', code);
    // Kurze Aussetzer von YouTube: einmal neu laden, bevor eine Meldung erscheint.
    if (v.src === 'yt' && ![100, 101, 150].includes(code) && this.retried !== v.key) {
      this.retried = v.key;
      setTimeout(() => {
        if (S?.video?.key !== v.key || this.view !== this.views.yt || this.view.state() === 1) return;
        this.quiet(2500);
        this.view.load(S.video.id, videoPos(S.video), S.video.playing);
      }, 1500);
      return;
    }
    this.broken = true;
    const url = v.src === 'yt' ? `https://www.youtube.com/watch?v=${v.id}` : `https://www.tiktok.com/@_/video/${v.id}`;
    const why = [101, 150].includes(code) ? 'Der Kanal erlaubt dieses Video nicht auf anderen Seiten.'
      : code === 2005 ? 'TikTok bremst gerade Abrufe von dieser Webadresse. Versuch es später noch einmal.'
      : code === 100 ? 'Das Video ist privat oder gelöscht.' : 'Das Video lässt sich nicht abspielen.';
    $('playerError').hidden = false;
    $('playerError').replaceChildren(el('b', {}, why),
      el('div', { class: 'row' },
        el('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener' }, 'Im Original öffnen'),
        UI.may() && el('button', { class: 'btn primary', onclick: () => Net.act('skip') }, 'Überspringen')));
  },

  user(a, pos) {
    if (!S?.video) return;
    this.holdUntil = Date.now() + (Net.isHost ? 0 : 700);
    this.lastSeek = 0;
    Net.act(a, { key: S.video.key, pos });
  },
  toggle() {
    const v = S?.video;
    if (!v) return;
    if (this.broken) { // Play nach einer Fehlermeldung ist ein neuer Versuch
      this.broken = false;
      $('playerError').hidden = true;
      this.quiet(2500);
      this.view?.load(v.id, videoPos(v), v.playing);
    }
    let pos = videoPos(v);
    if (!v.playing && this.view?.dur() && pos >= this.view.dur() - 1) pos = 0;
    this.user(v.playing ? 'pause' : 'play', pos);
  },
  applyVolume() { this.view?.volume(this.muted ? 0 : this.vol); },
  setVolume(v) { this.vol = v; this.muted = false; store.set('vol', v); this.applyVolume(); },
};
Player.holdUntil = 0;
