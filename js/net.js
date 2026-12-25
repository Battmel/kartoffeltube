// P2P-Verbindung: Alle Gäste verbinden sich mit dem Host (Daten), Webcams laufen direkt
// zwischen allen Browsern. Der kostenlose PeerJS-Server stellt nur den ersten Kontakt her.
const Net = {
  room: null, name: '', role: 'player', isHost: false, pid: null,
  peer: null, hostConn: null, conns: new Map(), offset: 0, bestRtt: Infinity, gen: 0, misses: 0,
  token: (() => {
    try { return (sessionStorage.kt_token ??= rid(24)); } catch { return rid(24); }
  })(),

  now() { return Date.now() + this.offset; },
  hostId() { return CONFIG.peerPrefix + this.room; },

  start(room, name, role) {
    Object.assign(this, { room, name, role });
    role !== 'obs' && (store.get('host_' + room, false) || this.tabHost() === room) ? this.openHost() : this.openGuest(false);
  },
  // Host-Markierung pro Tab, damit ein zweiter Tab im selben Browser sie nicht löscht.
  tabHost(v) {
    try { if (v !== undefined) sessionStorage.kt_host = v; return sessionStorage.kt_host; } catch { return ''; }
  },
  takeOver() {
    store.set('host_' + this.room, true);
    this.openHost();
  },

  reset() {
    this.gen++;
    clearTimeout(this.retryT);
    clearTimeout(this.openT);
    Media.dropAll();
    this.peer?.destroy();
    this.hostConn = null;
    this.conns.clear();
    return this.gen;
  },
  newPeer(id) {
    const o = CONFIG.iceServers.length ? { config: { iceServers: CONFIG.iceServers } } : {};
    return id ? new Peer(id, o) : new Peer(o);
  },
  common(peer, gen, onFatal) {
    peer.on('call', c => Media.incoming(c));
    peer.on('disconnected', () => {
      // Nur der Vermittlungsserver ist weg, bestehende P2P-Verbindungen laufen weiter.
      if (gen === this.gen && !peer.destroyed) setTimeout(() => gen === this.gen && !peer.destroyed && peer.disconnected && peer.reconnect(), 3000);
    });
    peer.on('error', e => {
      if (gen !== this.gen) return;
      if (e.type === 'peer-unavailable') {
        const id = String(e.message).split(' ').pop();
        if (!this.isHost && id === this.hostId()) this.hostMissing(gen);
        else Media.drop(id);
        return;
      }
      console.warn('PeerJS:', e.type, e.message);
      if (e.type === 'browser-incompatible') return UI.net('Dieser Browser unterstützt kein WebRTC. Nimm Chrome, Edge, Firefox oder Safari.');
      // PeerJS meldet erst den Fehler und schließt danach, deshalb kurz warten.
      setTimeout(() => gen === this.gen && peer.destroyed && onFatal(e), 0);
    });
  },

  // ---------- Host ----------
  openHost() {
    const gen = this.reset();
    this.isHost = true;
    UI.net('Raum wird geöffnet …');
    const peer = (this.peer = this.newPeer(this.hostId()));
    let started = false;
    this.common(peer, gen, e => {
      // Raum-ID schon belegt: Ein anderer Tab oder Freund ist Host, also als Gast beitreten.
      if (e.type === 'unavailable-id' && !started) return this.openGuest(true);
      UI.net('Vermittlungsserver nicht erreichbar, neuer Versuch …');
      this.retryT = setTimeout(() => gen === this.gen && this.openHost(), 4000);
    });
    peer.on('open', id => {
      if (gen !== this.gen) return;
      UI.net(null);
      if (started) return;
      started = true;
      store.set('host_' + this.room, true);
      this.tabHost(this.room);
      Host.begin(this.name, this.token, id);
      UI.connected();
    });
    peer.on('connection', c => this.accept(c, gen));
    this.every(gen, 3000, () => {
      for (const [pid, c] of this.conns) if (Date.now() - c.last > 15000) this.lost(pid, c.conn);
    });
  },
  accept(conn, gen) {
    let pid = null;
    const fail = () => pid && this.lost(pid, conn);
    conn.on('close', fail);
    conn.on('error', fail);
    conn.on('data', raw => {
      const m = this.parse(raw);
      if (!m || gen !== this.gen || !S) return;
      if (m.t === 'hello' && !pid) {
        if (S.players.filter(p => p.online).length >= 20) { this.sendTo(conn, { t: 'full' }); return; }
        const known = Host.tokens[str(m.token, 40)];
        const p = Host.join(str(m.token, 40), m.name, m.role, conn.peer, m.pid);
        pid = p.pid;
        const old = this.conns.get(pid);
        this.conns.set(pid, { conn, last: Date.now() });
        if (old) { this.sendTo(old.conn, { t: 'replaced' }); setTimeout(() => old.conn.close(), 500); }
        this.sendTo(conn, { t: 'welcome', pid, s: S, chat: Host.chat });
        if (!known && p.role !== 'obs') Host.say(`${p.name} ist da.`);
        Host.commit();
        return;
      }
      const c = this.conns.get(pid);
      if (!c || c.conn !== conn) return;
      c.last = Date.now();
      if (m.t === 'ping') this.sendTo(conn, { t: 'pong', c: m.c, h: Date.now() });
      if (m.t === 'act') Host.act(pid, m.a);
    });
  },
  lost(pid, conn) {
    if (this.conns.get(pid)?.conn !== conn) return;
    this.conns.delete(pid);
    conn.close();
    Host.leave(pid);
  },
  broadcast(m) {
    const raw = JSON.stringify(m);
    for (const { conn } of this.conns.values()) if (conn.open) conn.send(raw);
  },

  // ---------- Gast ----------
  openGuest(wasHost) {
    const gen = this.reset();
    this.isHost = false;
    this.wasHost = wasHost;
    this.misses = 0;
    UI.net('Verbinde mit dem Raum …');
    const peer = (this.peer = this.newPeer());
    this.common(peer, gen, () => {
      UI.net('Vermittlungsserver nicht erreichbar, neuer Versuch …');
      this.retryT = setTimeout(() => gen === this.gen && this.openGuest(wasHost), 4000);
    });
    let once = false;
    peer.on('open', () => { if (gen === this.gen && !once) { once = true; this.dial(gen); } });
    this.every(gen, 2000, () => {
      const c = this.hostConn;
      if (!c?.open) return;
      if (Date.now() - this.lastSeen > 9000) { this.hostConn = null; c.close(); this.hostMissing(gen); return; }
      this.sendTo(c, { t: 'ping', c: Date.now() });
    });
  },
  dial(gen) {
    if (gen !== this.gen) return;
    if (this.peer.disconnected) { this.retryT = setTimeout(() => this.dial(gen), 2000); return; }
    const c = this.peer.connect(this.hostId(), { reliable: true });
    if (!c) return this.hostMissing(gen);
    this.hostConn = c;
    clearTimeout(this.openT);
    this.openT = setTimeout(() => { if (this.hostConn === c && !c.open) { c.close(); this.hostMissing(gen); } }, 8000);
    c.on('open', () => {
      clearTimeout(this.openT);
      this.lastSeen = Date.now();
      this.bestRtt = Infinity;
      this.sendTo(c, { t: 'hello', token: this.token, name: this.name, role: this.role, pid: this.pid });
      this.sendTo(c, { t: 'ping', c: Date.now() });
    });
    c.on('close', () => { if (this.hostConn === c && c.open !== undefined && gen === this.gen) this.hostMissing(gen); });
    c.on('data', raw => {
      const m = this.parse(raw);
      if (!m || gen !== this.gen || this.hostConn !== c) return;
      this.lastSeen = Date.now();
      switch (m.t) {
        case 'welcome':
          this.pid = m.pid; S = m.s; this.misses = 0;
          store.set('host_' + this.room, false);
          this.tabHost('');
          UI.net(null); UI.chatReset(m.chat); UI.connected(); UI.render();
          break;
        case 'state': S = m.s; UI.render(); break;
        case 'chat': UI.chatAdd(m.m); break;
        case 'ev': UI.event(m.e); break;
        case 'pong': {
          const now = Date.now(), rtt = now - m.c;
          // Uhr des Hosts schätzen, die schnellste Antwort ist die genaueste.
          if (rtt <= this.bestRtt) { this.bestRtt = rtt; this.offset = m.h - (m.c + now) / 2; } else this.bestRtt += 2;
          break;
        }
        case 'replaced': this.stop('Du bist in einem anderen Tab in diesem Raum.'); break;
        case 'full': this.stop('Der Raum ist voll.'); break;
      }
    });
  },
  hostMissing(gen) {
    if (gen !== this.gen) return;
    this.hostConn = null;
    clearTimeout(this.openT);
    clearTimeout(this.retryT);
    this.misses++;
    if (this.wasHost && this.misses >= 2) { this.openHost(); return; }
    UI.net(S ? 'Der Host ist gerade weg. Neuer Versuch …' : 'In diesem Raum ist noch kein Host. Neuer Versuch …', (S || this.misses >= 2) && this.role !== 'obs');
    this.retryT = setTimeout(() => this.dial(gen), 3000);
  },
  stop(text) { this.reset(); UI.net(text); },

  // ---------- Gemeinsam ----------
  every(gen, ms, fn) { const t = setInterval(() => (gen === this.gen ? fn() : clearInterval(t)), ms); },
  parse(raw) { try { return typeof raw === 'string' && raw.length < 3e5 ? JSON.parse(raw) : null; } catch { return null; } },
  sendTo(conn, m) { if (conn.open) conn.send(JSON.stringify(m)); },
  act(a, data = {}) {
    const m = { a, ...data };
    if (this.isHost) { if (S) Host.act(this.pid, m); }
    else if (this.hostConn?.open) this.sendTo(this.hostConn, { t: 'act', a: m });
    else toast('Gerade keine Verbindung zum Host.');
  },
};
window.addEventListener('pagehide', () => { if (Net.isHost) Host.save(); Net.peer?.destroy(); });
