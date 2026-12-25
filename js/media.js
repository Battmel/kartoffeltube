// Webcams: Jeder schickt sein Bild direkt an alle anderen und nimmt deren Bilder an.
const Media = {
  local: new MediaStream(), cam: false, mic: false, busy: false,
  out: new Map(), in: new Map(),

  me() { return playerBy(Net.pid); },
  announce() { if (S) Net.act('media', { cam: this.cam, mic: this.mic }); },

  async set(kind, on) {
    if (this.busy) return;
    if (on && this.me() && this.me().role !== 'player') return toast(`Alle ${CONFIG.maxPlayers} Plätze sind belegt, du schaust zu.`);
    if (on && !navigator.mediaDevices?.getUserMedia) return toast('Kamera und Mikrofon gehen nur über https oder localhost.');
    this.busy = true;
    const type = kind === 'cam' ? 'video' : 'audio';
    const old = this.local.getTracks().find(t => t.kind === type);
    try {
      if (kind === 'mic' && old) old.enabled = on; // stumm schalten, ohne neu zu fragen
      else if (!on && old) { old.stop(); this.local.removeTrack(old); } // Kameralicht geht wirklich aus
      else if (on) {
        const s = await navigator.mediaDevices.getUserMedia(kind === 'cam'
          ? { video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 }, facingMode: 'user' } }
          : { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        const track = s.getTracks()[0];
        track.addEventListener('ended', () => { // Gerät abgezogen
          if (this.local.getTracks().includes(track)) { this.local.removeTrack(track); this[kind] = false; this.announce(); UI.render(); }
        });
        if (old) { old.stop(); this.local.removeTrack(old); }
        this.local.addTrack(track);
        for (const [id, call] of [...this.out]) {
          const sender = call.peerConnection?.getSenders().find(x => x.track?.kind === type);
          if (sender) sender.replaceTrack(track).catch(() => this.drop(id));
          else { this.out.delete(id); call.close(); } // Spur fehlte bisher: neu anrufen
        }
      }
      this[kind] = on;
    } catch (e) {
      const what = kind === 'cam' ? 'Kamera' : 'Mikrofon';
      toast(e.name === 'NotAllowedError' ? `${what} wurde im Browser nicht erlaubt.`
        : e.name === 'NotFoundError' ? `Kein Gerät gefunden: ${what}.`
        : `${what} lässt sich nicht starten. Nutzt es gerade ein anderes Programm?`, 5000);
    } finally { this.busy = false; }
    this.announce();
    this.sync();
    UI.render();
  },

  // Fehlende Anrufe starten, überflüssige beenden.
  sync() {
    if (!S || !Net.peer?.open) return;
    if (this.me()?.role !== 'player' && (this.cam || this.mic)) {
      this.local.getTracks().forEach(t => { t.stop(); this.local.removeTrack(t); });
      this.cam = this.mic = false;
      this.announce();
    }
    const ids = new Set(S.players.filter(p => p.online && p.pid !== Net.pid && p.peerId !== Net.peer.id).map(p => p.peerId));
    for (const [id, c] of [...this.out]) if (!ids.has(id) || !this.local.getTracks().length) { this.out.delete(id); c.close(); }
    for (const [id, c] of [...this.in]) if (!ids.has(id) && Date.now() - c.at > 10000) { this.in.delete(id); c.call.close(); }
    if (!this.local.getTracks().length) return;
    for (const id of ids) {
      if (this.out.has(id)) continue;
      const c = Net.peer.call(id, this.local);
      if (!c) continue;
      this.out.set(id, c);
      const gone = () => { if (this.out.get(id) === c) { this.out.delete(id); setTimeout(() => this.sync(), 3000); } };
      c.on('close', gone);
      c.on('error', gone);
    }
  },
  incoming(call) {
    const old = this.in.get(call.peer), entry = { call, stream: null, at: Date.now() };
    this.in.set(call.peer, entry);
    call.answer();
    call.on('stream', s => { entry.stream = s; UI.render(); });
    call.on('close', () => { if (this.in.get(call.peer) === entry) { this.in.delete(call.peer); UI.render(); } });
    call.on('error', () => {});
    old?.call.close();
  },
  drop(id) { const c = this.out.get(id); this.out.delete(id); c?.close(); },
  dropAll() {
    const all = [...this.out.values(), ...[...this.in.values()].map(x => x.call)];
    this.out.clear(); this.in.clear();
    all.forEach(c => c.close());
  },
  stream(p) { return p.pid === Net.pid ? this.local : this.in.get(p.peerId)?.stream; },
};

// Lacherkennung mit MediaPipe Face Landmarker (Nachfolger von Face Mesh).
// Läuft komplett lokal, kein Bild verlässt dafür den Rechner.
const Face = {
  model: null, loading: null, error: null, testing: false, score: 0, seen: false,
  base: 0, since: 0, lastSent: 0, cal: null, busyUntil: 0,

  load() {
    return (this.loading ??= (async () => {
      const vision = await import(CONFIG.mediapipe + '/vision_bundle.mjs');
      const files = await vision.FilesetResolver.forVisionTasks(CONFIG.mediapipe + '/wasm');
      const make = delegate => vision.FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: CONFIG.faceModel, delegate },
        runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true,
      });
      try { this.model = await make('GPU'); } catch { this.model = await make('CPU'); }
      this.error = null;
    })().catch(e => {
      console.warn('Lacherkennung:', e);
      this.error = 'Die Lacherkennung konnte nicht geladen werden.';
      setTimeout(() => (this.loading = null), 5000);
    }));
  },
  threshold() { return .95 - .0085 * (S?.cfg.sens ?? 50); },
  playing() {
    return inGame(Net.pid) && !S.wheel && Net.now() >= S.game.startAt && S.game.hearts[heartKey(Net.pid)] > 0;
  },
  start() { setInterval(() => this.step(), 110); },

  step() {
    const active = this.playing(), wanted = Media.cam && (active || this.testing || (S?.game?.active && inGame(Net.pid)));
    if (!wanted) { if (this.score) { this.score = 0; this.since = 0; UI.meter(); } return; }
    if (!this.model) { this.load(); UI.meter(); return; }
    const video = document.querySelector('.tile.me video');
    if (!video || video.readyState < 2 || !video.videoWidth) return;
    let res;
    try { res = this.model.detectForVideo(video, performance.now()); } catch (e) { this.error = 'Die Lacherkennung ist gestoppt.'; console.warn(e); return; }
    const cats = res.faceBlendshapes?.[0]?.categories;
    this.seen = !!cats;
    let raw = 0;
    if (cats) {
      const g = n => cats.find(c => c.categoryName === n)?.score ?? 0;
      const smile = (g('mouthSmileLeft') + g('mouthSmileRight')) / 2;
      raw = Math.min(1, smile + (smile > .2 ? g('jawOpen') * .4 : 0)); // offener Mund zählt nur beim Lächeln
    }
    if (this.cal && cats) this.cal.push(raw);
    this.score = cats ? clamp((raw - this.base) / (1 - this.base), 0, 1) : 0;
    UI.meter();
    const now = Date.now();
    if (!active || this.score < this.threshold()) { this.since = 0; return; }
    this.since ||= now;
    if (now - this.since >= CONFIG.laughHoldMs && now - this.lastSent > CONFIG.laughCooldownMs + 100) {
      this.lastSent = now;
      Net.act('laugh');
    }
  },
  async calibrate() {
    if (!Media.cam) return toast('Schalte zuerst deine Kamera ein.');
    this.testing = true;
    toast('Schau zwei Sekunden neutral in die Kamera.', 2500);
    await this.load();
    this.cal = [];
    setTimeout(() => {
      const c = this.cal.sort((a, b) => a - b);
      this.cal = null;
      if (c.length < 5) return toast('Kein Gesicht erkannt. Mehr Licht hilft oft.');
      this.base = Math.min(.6, c[c.length >> 1]);
      toast('Eingemessen.');
    }, 2300);
  },
};
