// Raumzustand und Spielregeln. Nur der Browser des Hosts führt diese Regeln aus,
// alle anderen schicken Wünsche und bekommen den fertigen Zustand zurück.
let S = null; // aktueller Raumzustand, bei allen gleich

const TEAM = { orange: 'Team Orange', black: 'Team Schwarz' };
const heartKey = pid => (S.game?.mode === 'team' ? S.cfg.teams[pid] : pid);
const playerBy = pid => S?.players.find(p => p.pid === pid);
const inGame = pid => {
  const p = playerBy(pid);
  if (!S?.game?.active || !p || p.role !== 'player') return false;
  if (S.game.mode === 'solo') return pid === S.game.solo;
  if (S.game.mode === 'team') return !!S.cfg.teams[pid];
  return true;
};
const videoPos = v => (v.playing ? v.pos + Math.max(0, (Net.now() - v.at) / 1000) : v.pos);

const Host = {
  tokens: {}, chat: [], lastHit: {}, wheelTimer: null,

  fresh() {
    return {
      locked: false, hostPid: null, players: [], video: null, ratio: '16:9', queue: [],
      cfg: { mode: 'ffa', hearts: 5, sens: 50, solo: null, teams: {} },
      game: null, wheel: null,
      punish: store.get('punish', CONFIG.punishments),
    };
  },

  // Raum öffnen: neu, nach einem Neuladen oder als Übernahme vom alten Host.
  begin(name, token, peerId) {
    if (S) { // Übernahme: Zeitstempel auf die eigene Uhr umrechnen
      const o = Net.offset;
      if (S.video) S.video.at -= o;
      if (S.game) S.game.startAt -= o;
      if (S.wheel?.spin) S.wheel.spin.start -= o;
      this.tokens = {};
    } else {
      const saved = store.get('room_' + Net.room, null);
      if (saved && Date.now() - saved.at < 12 * 3600e3) {
        S = saved.S; this.tokens = saved.tokens; this.chat = saved.chat; Net.pid = S.hostPid;
      } else S = this.fresh();
    }
    Net.offset = 0;
    S.players.forEach(p => (p.online = false));
    const me = this.join(token, name, 'player', peerId, Net.pid);
    S.hostPid = Net.pid = me.pid;
    this.tidy();
    if (S.wheel?.spin) this.announceLater();
    this.commit();
    UI.chatReset(this.chat);
  },

  join(token, name, role, peerId, lastPid) {
    let p = playerBy(Object.hasOwn(this.tokens, token) ? this.tokens[token] : null);
    if (!p && lastPid) { const q = playerBy(lastPid); if (q && !q.online) p = q; }
    if (!p) {
      p = { pid: rid(6), role: 'viewer', cam: false, mic: false, joined: Date.now() };
      S.players.push(p);
    }
    this.tokens[token] = p.pid;
    Object.assign(p, { name: str(name, 20) || 'Knolle', peerId, online: true, cam: false, mic: false });
    if (role === 'obs') p.role = 'obs';
    this.tidy();
    return p;
  },

  leave(pid) {
    const p = playerBy(pid);
    if (!p || !p.online) return;
    p.online = p.cam = p.mic = false;
    if (p.role !== 'obs') this.say(`${p.name} ist weg.`);
    this.tidy();
    this.commit();
  },

  // Abwesende entfernen (während einer Runde bleiben ihre Herzen gespeichert), Plätze vergeben.
  tidy() {
    if (!S.game?.active) S.players = S.players.filter(p => p.online || p.pid === S.hostPid);
    let seats = S.players.filter(p => p.role === 'player' && p.online).length;
    for (const p of S.players) {
      if (p.role === 'viewer' && p.online && seats < CONFIG.maxPlayers) { p.role = 'player'; seats++; }
    }
    const players = S.players.filter(p => p.role === 'player');
    if (seats > CONFIG.maxPlayers) players.filter(p => p.online).slice(CONFIG.maxPlayers).forEach(p => (p.role = 'viewer'));
    const t = S.cfg.teams;
    Object.keys(t).forEach(pid => playerBy(pid) || delete t[pid]);
    for (const p of players) {
      if (t[p.pid]) continue;
      const c = Object.values(t);
      t[p.pid] = c.filter(x => x === 'orange').length <= c.filter(x => x === 'black').length ? 'orange' : 'black';
    }
    if (!playerBy(S.cfg.solo)) S.cfg.solo = players[0]?.pid ?? null;
    if (S.game?.active && S.game.mode === 'ffa') players.forEach(p => (S.game.hearts[p.pid] ??= S.game.max));
  },

  commit() {
    clearTimeout(this.saveT);
    this.saveT = setTimeout(() => this.save(), 400);
    Net.broadcast({ t: 'state', s: S });
    UI.render();
  },
  save() { if (Net.isHost && S) store.set('room_' + Net.room, { at: Date.now(), S, tokens: this.tokens, chat: this.chat }); },
  event(e) { Net.broadcast({ t: 'ev', e }); UI.event(e); },
  say(text, pid = null) {
    const m = { pid, name: pid ? playerBy(pid)?.name : null, text };
    this.chat.push(m);
    if (this.chat.length > 100) this.chat.shift();
    Net.broadcast({ t: 'chat', m });
    UI.chatAdd(m);
  },

  cleanVideo(v) {
    if (!v || !(v.src === 'yt' ? /^[\w-]{11}$/ : /^\d{15,22}$/).test(v.id || '')) return null;
    return {
      key: rid(8), src: v.src === 'yt' ? 'yt' : 'tt', id: v.id, title: str(v.title, 140) || 'Video',
      ratio: v.ratio === '9:16' ? '9:16' : '16:9', pos: clamp(num(v.pos), 0, 1e6),
    };
  },
  load(v) {
    // Kurzer Vorlauf, damit alle Player Zeit zum Laden haben.
    S.video = { ...v, playing: !S.wheel, at: Date.now() + 1500 };
    S.ratio = v.ratio;
  },
  setPlaying(on, pos) {
    if (!S.video) return;
    S.video.pos = pos == null ? videoPos(S.video) : clamp(num(pos), 0, 1e6);
    S.video.at = Date.now();
    S.video.playing = on;
  },
  next() {
    if (S.queue.length) this.load(S.queue.shift());
    else S.video = null;
  },

  // Alle Wünsche laufen hier durch.
  act(pid, a) {
    const p = playerBy(pid);
    if (!p || !a || typeof a !== 'object') return;
    if (p.role === 'obs') return;
    const host = pid === S.hostPid;
    const may = host || !S.locked;
    const v = S.video;
    switch (a.a) {
      // --- immer erlaubt
      case 'chat': { const t = str(a.text, 300); if (t) this.say(t, pid); return; }
      case 'name': p.name = str(a.name, 20) || p.name; break;
      case 'media': p.cam = !!a.cam && p.role === 'player'; p.mic = !!a.mic && p.role === 'player'; break;
      case 'laugh': this.hit(pid, true); return;
      case 'ended': if (!v || !v.playing || v.key !== a.key) return; this.next(); break;
      case 'wheelSpin': if (!may && heartKey(pid) !== S.wheel?.key) return; this.spin(); return;
      // --- Video
      case 'load': { const n = may && this.cleanVideo(a.video); if (!n) return; this.load(n); break; }
      case 'queueAdd': {
        const n = may && this.cleanVideo(a.video);
        if (!n || S.queue.length >= 50) return;
        v ? S.queue.push({ ...n, by: p.name }) : this.load(n);
        break;
      }
      case 'queuePlay': case 'queueDel': case 'queueUp': {
        const i = S.queue.findIndex(q => q.key === a.key);
        if (!may || i < 0) return;
        const [q] = S.queue.splice(i, 1);
        if (a.a === 'queuePlay') this.load(q);
        if (a.a === 'queueUp') S.queue.splice(Math.max(0, i - 1), 0, q);
        break;
      }
      case 'play': case 'pause': if (!may || !v || v.key !== a.key || (S.wheel && a.a === 'play')) return; this.setPlaying(a.a === 'play', a.pos); break;
      case 'seek': if (!may || !v || v.key !== a.key) return; this.setPlaying(v.playing, a.pos); break;
      case 'skip': if (!may || !v) return; this.next(); break;
      case 'ratio': if (!may) return; S.ratio = a.r === '9:16' ? '9:16' : '16:9'; break;
      // --- Challenge
      case 'cfg':
        if (!may) return;
        if (a.hearts != null) S.cfg.hearts = clamp(Math.round(num(a.hearts, 5)), 3, 10);
        if (a.sens != null) S.cfg.sens = clamp(Math.round(num(a.sens, 50)), 0, 100);
        if (['ffa', 'team', 'solo'].includes(a.mode)) S.cfg.mode = a.mode;
        if (playerBy(a.solo)) S.cfg.solo = a.solo;
        if (playerBy(a.pid) && TEAM[a.team]) S.cfg.teams[a.pid] = a.team;
        break;
      case 'gameStart': if (!may || S.game?.active) return; if (!this.startGame()) return; break;
      case 'gameStop': if (!may || !S.game?.active) return; S.game = null; this.tidy(); this.say('Challenge beendet.'); break;
      case 'hit': if (may) this.hit(a.pid, false); return;
      case 'heal': {
        const k = may && inGame(a.pid) && heartKey(a.pid);
        if (!k || S.wheel || !(S.game.hearts[k] < S.game.max)) return;
        S.game.hearts[k]++;
        break;
      }
      case 'punishAdd': { const t = str(a.text, 80); if (!may || !t || S.punish.length >= 24 || S.punish.includes(t)) return; S.punish.push(t); store.set('punish', S.punish); break; }
      case 'punishDel': if (!may || S.punish.length <= 2) return; S.punish = S.punish.filter(t => t !== a.text); store.set('punish', S.punish); break;
      case 'wheelOpen': if (!may || S.wheel) return; this.openWheel(null, 'Glücksrad'); break;
      case 'wheelClose': if (!may || !S.wheel) return; if (S.wheel.spin && Date.now() < S.wheel.spin.start + S.wheel.spin.dur) return; this.closeWheel(); break;
      case 'lock': if (!host) return; S.locked = !!a.on; break;
      default: return;
    }
    this.commit();
  },

  // ---------- Spielregeln ----------
  startGame() {
    const { mode, hearts, solo, teams } = S.cfg;
    const players = S.players.filter(p => p.role === 'player' && p.online);
    const g = { active: true, mode, max: hearts, hearts: {}, laughs: {}, solo, cool: {}, startAt: Date.now() + 4000 };
    if (mode === 'team') {
      for (const t of ['orange', 'black']) {
        if (!players.some(p => teams[p.pid] === t)) { this.say(`${TEAM[t]} ist noch leer. Teilt die Teams neu auf.`); return false; }
        g.hearts[t] = hearts;
      }
    } else if (mode === 'solo') {
      if (!players.some(p => p.pid === solo)) return false;
      g.hearts[solo] = hearts;
    } else players.forEach(p => (g.hearts[p.pid] = hearts));
    S.game = g;
    this.lastHit = {};
    this.say('Die Challenge startet. Ab jetzt nicht lachen!');
    return true;
  },

  hit(pid, auto) {
    const now = Date.now();
    if (S.wheel || !inGame(pid) || now < S.game.startAt) return;
    const g = S.game, key = heartKey(pid), gap = now - (this.lastHit[pid] || 0);
    // KI-Treffer haben 3 Sekunden Pause, von Hand nur ein Schutz gegen Doppelklicks.
    if (!(g.hearts[key] > 0) || gap < (auto ? CONFIG.laughCooldownMs : 400)) return;
    this.lastHit[pid] = now;
    g.hearts[key]--;
    g.laughs[pid] = (g.laughs[pid] || 0) + 1;
    const dead = g.hearts[key] === 0;
    this.event({ e: 'hit', pid, dead });
    if (dead) this.openWheel(key, TEAM[key] || playerBy(pid).name);
    this.commit();
  },

  openWheel(key, label) {
    S.wheel = { key, label, items: [...S.punish], spin: null, resume: !!S.video?.playing };
    this.setPlaying(false);
  },
  spin() {
    if (!S.wheel || S.wheel.spin) return;
    const r = crypto.getRandomValues(new Uint32Array(2));
    S.wheel.spin = { index: r[0] % S.wheel.items.length, off: .12 + .76 * (r[1] / 2 ** 32), turns: 7, start: Date.now() + 250, dur: 7000 };
    this.announceLater();
    this.commit();
  },
  announceLater() {
    const w = S.wheel;
    clearTimeout(this.wheelTimer);
    if (w.said) return;
    this.wheelTimer = setTimeout(() => {
      if (S.wheel !== w) return;
      w.said = true;
      this.say(`Strafe für ${w.key ? w.label : 'alle'}: ${w.items[w.spin.index]}`);
    }, Math.max(0, w.spin.start + w.spin.dur - Date.now()));
  },
  closeWheel() {
    const w = S.wheel, g = S.game;
    S.wheel = null;
    if (w.key && g?.active) {
      const keys = Object.keys(g.hearts).filter(k => g.mode === 'team' || playerBy(k)?.online || g.hearts[k] === 0);
      const alive = keys.filter(k => g.hearts[k] > 0);
      if (alive.length <= 1) {
        const n = alive[0] && (TEAM[alive[0]] || playerBy(alive[0]).name);
        const text = n ? `${n} gewinnt die Challenge!` : `${w.label} hat verloren. Runde vorbei!`;
        S.game = { ...g, active: false, result: text };
        this.tidy();
        this.say(text);
        this.event({ e: 'over' });
        return;
      }
    }
    if (w.resume) this.setPlaying(true);
  },
};
