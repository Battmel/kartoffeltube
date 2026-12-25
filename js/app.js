// Oberfläche: zeigt den Raumzustand an und schickt Klicks als Wünsche an den Host.
const UI = {
  tiles: new Map(), shownStart: 0, joined: false,

  may() { return !!S && Net.role !== 'obs' && (Net.isHost || !S.locked); },

  net(text, takeover = false) {
    $('netbar').hidden = !text;
    $('netText').textContent = text || '';
    $('btnTakeover').hidden = !takeover;
  },
  connected() { this.joined = true; if (Net.role !== 'obs') Media.announce(); },

  render() {
    if (!S) return;
    const may = this.may(), v = S.video, tall = S.ratio === '9:16';
    document.body.classList.toggle('r916', tall);
    $('ratio').querySelectorAll('button').forEach(b => {
      const on = b.dataset.ratio === S.ratio;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.disabled = !may;
    });
    $('videoTitle').textContent = v?.title || '';
    $('cPlay').replaceChildren(icon(v?.playing ? 'pause' : 'play'));
    $('cPlay').setAttribute('aria-label', v?.playing ? 'Pause' : 'Abspielen');
    for (const id of ['cPlay', 'cSkip', 'cSeek', 'cBack', 'cFwd']) $(id).disabled = !may || !v;
    for (const id of ['playNow', 'addQueue']) $(id).disabled = !may;
    const player = Media.me()?.role === 'player';
    for (const [id, on, name, label] of [['cMic', Media.mic, 'mic', 'Mikro'], ['cCam', Media.cam, 'cam', 'Kamera']]) {
      $(id).replaceChildren(icon(on ? name : name + 'off'), el('span', { class: 'lbl' }, label));
      $(id).setAttribute('aria-label', label);
      $(id).classList.toggle('off', !on);
      $(id).setAttribute('aria-pressed', on);
      $(id).disabled = !player;
    }
    $('cNative').setAttribute('aria-pressed', Player.native);
    this.volume();
    this.queue(may);
    this.cams(may);
    this.game(may);
    this.dialogs(may);
    Player.apply();
    Media.sync();
    Wheel.render();
  },
  volume() { $('cMute').replaceChildren(icon(Player.muted || !Player.vol ? 'mute' : 'vol')); $('cVol').value = Player.muted ? 0 : Player.vol; },

  queue(may) {
    $('queueCount').textContent = S.queue.length || '';
    $('queue').replaceChildren(...(S.queue.length ? S.queue.map((q, i) => el('li', {},
      el('button', { class: 'thumb', title: 'Jetzt abspielen', disabled: !may, onclick: () => Net.act('queuePlay', { key: q.key }) },
        q.src === 'yt' ? el('img', { src: `https://i.ytimg.com/vi/${q.id}/mqdefault.jpg`, alt: '', loading: 'lazy' }) : 'TikTok'),
      el('div', { class: 'info' }, el('b', { title: q.title }, q.title), el('small', {}, 'von ' + q.by)),
      may && i > 0 && el('button', { class: 'mini', title: 'Nach oben', 'aria-label': 'Nach oben', onclick: () => Net.act('queueUp', { key: q.key }) }, icon('up')),
      may && el('button', { class: 'mini', title: 'Entfernen', 'aria-label': 'Entfernen', onclick: () => Net.act('queueDel', { key: q.key }) }, icon('x')),
    )) : [el('li', { class: 'none' }, 'Leer. Hänge oben Videos mit „Zur Liste“ an.')]));
  },

  hearts(key) {
    const g = S.game;
    if (!g?.active || g.hearts[key] == null) return '';
    return el('div', { class: 'hearts', role: 'img', 'aria-label': `${g.hearts[key]} von ${g.max} Herzen` },
      ...Array.from({ length: g.max }, (_, i) => { const h = icon('heart'); if (i >= g.hearts[key]) h.classList.add('lost'); return h; }));
  },

  cams(may) {
    const list = S.players.filter(p => p.role === 'player' && p.online), g = S.game;
    for (const [pid, t] of this.tiles) if (!list.some(p => p.pid === pid)) { t.root.remove(); this.tiles.delete(pid); }
    list.forEach((p, i) => {
      let t = this.tiles.get(p.pid);
      if (!t) {
        t = { video: el('video', { autoplay: true, playsInline: true }), ava: el('div', { class: 'ava' }), over: el('div') };
        t.root = el('div', { class: 'tile' }, t.video, t.ava, t.over);
        this.tiles.set(p.pid, t);
      }
      if ($('cams').children[i] !== t.root) $('cams').insertBefore(t.root, $('cams').children[i] || null);
      const me = p.pid === Net.pid, stream = Media.stream(p);
      t.video.muted = me;
      t.video.volume = this.voice;
      if (stream && t.video.srcObject !== stream) { t.video.srcObject = stream; t.video.play().catch(() => {}); }
      if (!stream) t.video.srcObject = null;
      const cam = me ? Media.cam : p.cam;
      t.video.style.visibility = cam && stream ? '' : 'hidden';
      t.ava.hidden = !!(cam && stream);
      t.ava.replaceChildren(p.name.slice(0, 1).toUpperCase(), cam && !stream ? el('small', {}, 'Kamera verbindet …') : '');
      const team = (g?.active ? g.mode : S.cfg.mode) === 'team' && S.cfg.teams[p.pid];
      const key = heartKey(p.pid), playing = inGame(p.pid), out = playing && g.hearts[key] === 0;
      for (const [c, on] of [['me', me], ['orange', team === 'orange'], ['black', team === 'black'], ['out', out]]) t.root.classList.toggle(c, !!on);
      const mic = me ? Media.mic : p.mic;
      t.over.replaceChildren(
        playing && g.mode !== 'team' ? this.hearts(key) : '',
        out ? el('div', { class: 'outmark' }, 'RAUS') : '',
        el('div', { class: 'name' }, !mic ? icon('micoff') : '', el('span', {}, p.name + (me ? ' (du)' : '')),
          playing && g.laughs[p.pid] ? el('small', { title: 'Lacher in dieser Runde' }, `${g.laughs[p.pid]}×`) : ''),
        playing && may && !out ? el('div', { class: 'adj' },
          el('button', { title: 'Hat gelacht: 1 Herz abziehen', 'aria-label': `${p.name}: Herz abziehen`, onclick: () => Net.act('hit', { pid: p.pid }) }, icon('minus')),
          el('button', { title: 'Fehlalarm: 1 Herz zurück', 'aria-label': `${p.name}: Herz zurückgeben`, onclick: () => Net.act('heal', { pid: p.pid }) }, icon('plus'))) : '',
        me && playing ? el('div', { class: 'smile' }, el('span', { id: 'mySmile' })) : '');
    });
    const n = S.players.filter(p => p.online && p.role !== 'obs').length, w = S.players.filter(p => p.online && p.role === 'viewer').length;
    $('people').textContent = `${n} online${w ? `, ${w} schauen zu` : ''}`;
  },

  game(may) {
    const g = S.game, bar = $('gamebar');
    bar.hidden = !g;
    if (!g) return;
    const btn = (label, a, cls = '') => el('button', { class: 'btn small ' + cls, onclick: () => Net.act(a) }, label);
    if (!g.active) {
      bar.replaceChildren(el('strong', {}, g.result), el('span', { class: 'spacer' }), may && btn('Neue Runde', 'gameStart', 'primary') || '');
      return;
    }
    const teams = g.mode === 'team' ? ['orange', 'black'].map(t => el('div', { class: 'team' }, TEAM[t], this.hearts(t))) : [];
    const info = { ffa: 'Frei für alle', team: '', solo: `${playerBy(g.solo)?.name || 'Solo'} muss durchhalten` }[g.mode];
    bar.replaceChildren(el('strong', {}, 'Nicht lachen!'), info, ...teams, el('span', { class: 'spacer' }), may ? btn('Beenden', 'gameStop') : '');
    if (g.startAt !== this.shownStart) { this.shownStart = g.startAt; this.countdown(g); }
  },
  countdown(g) {
    let last = null;
    const run = () => {
      const left = Math.ceil((g.startAt - Net.now()) / 1000);
      if (S.game?.startAt !== g.startAt || left < 0 || left > 5) { $('countdown').hidden = true; return; }
      if (left !== last) {
        last = left;
        $('countdown').hidden = left > 3;
        $('countdown').textContent = left || 'Los!';
        $('countdown').style.fontSize = left ? '' : '18vh';
        if (left <= 3) Sfx.beep(left === 0);
      }
      setTimeout(run, 80);
    };
    run();
  },

  event(e) {
    if (e.e === 'hit') {
      const t = this.tiles.get(e.pid)?.root;
      if (t) { t.classList.remove('hit'); void t.offsetWidth; t.classList.add('hit'); setTimeout(() => t.classList.remove('hit'), 1300); }
      e.dead ? Sfx.out() : Sfx.hit();
    }
    if (e.e === 'over') Sfx.fanfare();
  },

  dialogs(may) {
    const put = (id, val) => { if (document.activeElement !== $(id)) $(id).value = val; };
    const c = S.cfg, active = !!S.game?.active, players = S.players.filter(p => p.role === 'player' && p.online);
    $('cfgBox').disabled = !may || active;
    document.querySelectorAll('#modes input').forEach(r => (r.checked = r.value === c.mode));
    put('cfgHearts', c.hearts); $('oHearts').textContent = c.hearts;
    put('cfgSens', c.sens); $('oSens').textContent = c.sens + ' %';
    if (!$('assign').contains(document.activeElement) || document.activeElement.tagName !== 'SELECT') {
      $('assign').replaceChildren(...(c.mode === 'team' ? players.map(p => el('div', { class: 'assign-row' }, p.name,
        el('div', { class: 'seg' }, ...[['orange', 'o', 'Orange'], ['black', 'b', 'Schwarz']].map(([t, k, n]) =>
          el('button', { type: 'button', class: `${k} ${c.teams[p.pid] === t ? 'on' : ''}`, 'aria-pressed': String(c.teams[p.pid] === t), onclick: () => Net.act('cfg', { pid: p.pid, team: t }) }, n)))))
        : c.mode === 'solo' ? [el('label', { class: 'assign-row' }, 'Wer darf nicht lachen?',
          el('select', { onchange: e => { e.target.blur(); Net.act('cfg', { solo: e.target.value }); } }, ...players.map(p => el('option', { value: p.pid, selected: p.pid === c.solo }, p.name))))] : []));
    }
    $('punish').replaceChildren(...S.punish.map(t => el('li', {}, t,
      may && S.punish.length > 2 && el('button', { class: 'mini', 'aria-label': 'Strafe entfernen: ' + t, onclick: () => Net.act('punishDel', { text: t }) }, icon('x')))));
    $('punishForm').hidden = $('wheelTest').hidden = $('gameToggle').hidden = !may;
    $('gameToggle').textContent = active ? 'Challenge beenden' : 'Challenge starten';
    $('lockRow').hidden = !Net.isHost;
    $('setLock').checked = S.locked;
    this.meter();
  },
  meter() {
    const over = Face.score >= Face.threshold(), pct = Face.score * 100 + '%';
    const own = $('mySmile');
    if (own) own.style.width = pct;
    if (!$('dlgChallenge').open) return;
    $('meter').querySelector('span').style.width = pct;
    $('meter').querySelector('em').style.left = Face.threshold() * 100 + '%';
    $('meter').classList.toggle('over', over);
    const on = Face.testing || inGame(Net.pid);
    $('faceTest').textContent = Face.testing ? 'Test stoppen' : 'Testen';
    $('faceStatus').textContent = !Media.cam ? 'Deine Kamera ist aus. Ohne Kamera zählt nur der Knopf zum Herz-Abziehen.'
      : Face.error || (!on ? 'Läuft nur in deinem Browser und startet mit der Challenge.'
      : !Face.model ? 'KI wird geladen (einmalig rund 18 MB) …'
      : !Face.seen ? 'Kein Gesicht erkannt.' : over ? 'Erwischt, das zählt als Lachen!' : 'Gesicht erkannt. Über dem weißen Strich zählt es als Lachen.');
  },

  chatReset(list) { $('messages').replaceChildren(); (list || []).forEach(m => this.chatAdd(m)); },
  chatAdd(m) {
    const box = $('messages'), end = box.scrollHeight - box.scrollTop - box.clientHeight < 60 || !box.childElementCount;
    const hue = m.pid ? [...m.pid].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 360 : 0;
    box.append(m.pid ? el('p', {}, el('b', { style: `color:hsl(${hue} 85% 70%)` }, m.name), ': ' + m.text) : el('p', { class: 'sys' }, m.text));
    while (box.childElementCount > 150) box.firstChild.remove();
    if (end) box.scrollTop = box.scrollHeight;
  },

  streamer(on) {
    document.body.classList.toggle('streamer', on);
    if (on) this.wake();
  },
  wake() {
    document.body.classList.add('awake');
    clearTimeout(this.sleepT);
    this.sleepT = setTimeout(() => document.body.classList.remove('awake'), 2200);
  },
  voice: store.get('voice', 100) / 100,
};

// ---------- Links und Suche ----------
async function submitVideo(action) {
  const text = $('urlInput').value.trim();
  if (!text) return $('urlInput').focus();
  const link = parseLink(text);
  if (!link) {
    if (/^https?:\/\//i.test(text)) return toast('Diesen Link kenne ich nicht. Es gehen YouTube und TikTok.');
    return search(text);
  }
  $('urlInput').value = '';
  const video = await resolveVideo(link);
  if (!video) return toast('Dieser Kurzlink ließ sich nicht öffnen. Kopiere den vollen TikTok-Link aus dem Browser.', 5000);
  Net.act(action, { video });
}
async function search(q) {
  const key = store.get('ytkey', '');
  if (!key) {
    window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent(q), '_blank', 'noopener');
    return toast('Suche in neuem Tab geöffnet. Kopiere dort den Link hierher.', 5000);
  }
  try {
    const r = await fetch('https://www.googleapis.com/youtube/v3/search?' + new URLSearchParams({ part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: 10, q, key }));
    const d = await r.json();
    if (!r.ok) throw new Error(d.error?.message);
    const plain = h => new DOMParser().parseFromString(h, 'text/html').body.textContent;
    $('results').replaceChildren(...(d.items.length ? d.items.map(i => el('button', {
      type: 'button',
      onclick: () => {
        $('results').hidden = true; $('urlInput').value = '';
        Net.act('queueAdd', { video: { src: 'yt', id: i.id.videoId, ratio: '16:9', pos: 0, title: plain(i.snippet.title) } });
      },
    }, el('img', { src: i.snippet.thumbnails.medium.url, alt: '' }), el('span', {}, plain(i.snippet.title), el('br'), el('small', {}, plain(i.snippet.channelTitle))))) : ['Nichts gefunden.']));
    $('results').hidden = false;
  } catch (e) { console.warn(e); toast('Die YouTube-Suche hat nicht geklappt. Prüfe den API-Schlüssel in den Einstellungen.', 5000); }
}

// ---------- Bedienung ----------
const roomUrl = () => `${location.origin}${location.pathname}?room=${Net.room}`;
const on = (id, ev, fn) => $(id).addEventListener(ev, fn);

on('urlForm', 'submit', e => { e.preventDefault(); submitVideo('load'); });
on('addQueue', 'click', () => submitVideo('queueAdd'));
document.addEventListener('click', e => { if (!$('urlForm').contains(e.target)) $('results').hidden = true; });
$('ratio').querySelectorAll('button').forEach(b => b.addEventListener('click', () => Net.act('ratio', { r: b.dataset.ratio })));

on('cPlay', 'click', () => Player.toggle());
on('cBack', 'click', () => Player.seekBy(-10));
on('cFwd', 'click', () => Player.seekBy(10));
on('cNative', 'click', () => { Player.setNative(!Player.native); UI.render(); toast(Player.native ? 'YouTube-Steuerung im Video ist an.' : 'YouTube-Steuerung im Video ist aus.'); });
on('cSkip', 'click', () => Net.act('skip'));
on('cMute', 'click', () => { Player.muted = !Player.muted; Player.applyVolume(); UI.volume(); });
on('cVol', 'input', e => { Player.setVolume(+e.target.value); $('cMute').replaceChildren(icon(Player.vol ? 'vol' : 'mute')); });
let seeking = false;
on('cSeek', 'input', e => { seeking = true; $('cTime').textContent = fmt(e.target.value / 1000 * (Player.view?.dur() || 0)); });
on('cSeek', 'change', e => { seeking = false; const d = Player.view?.dur(); if (d) Player.user('seek', e.target.value / 1000 * d); });
on('cMic', 'click', () => Media.set('mic', !Media.mic));
on('cCam', 'click', () => Media.set('cam', !Media.cam));
on('cFull', 'click', () => (document.fullscreenElement ? document.exitFullscreen() : $('stage').requestFullscreen?.()));
on('unblock', 'click', () => { Player.quiet(); Player.view?.play(); $('unblock').hidden = true; Player.wantSince = Date.now(); });

on('chatForm', 'submit', e => { e.preventDefault(); const t = $('chatInput').value.trim(); if (t) { Net.act('chat', { text: t }); $('chatInput').value = ''; } });
on('btnInvite', 'click', () => copy(roomUrl(), 'Einladungslink kopiert.'));
on('btnTakeover', 'click', () => Net.takeOver());

on('btnStreamer', 'click', () => UI.streamer(true));
on('sExit', 'click', () => UI.streamer(false));
on('sChat', 'click', () => document.body.classList.toggle('s-chat'));
document.addEventListener('mousemove', () => document.body.classList.contains('streamer') && UI.wake());
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && Net.role !== 'obs') UI.streamer(false);
  if (/^Arrow(Left|Right)$/.test(e.key) && document.activeElement?.tagName !== 'INPUT' && UI.joined && !document.querySelector('dialog[open]')) Player.seekBy(e.key === 'ArrowLeft' ? -10 : 10);
  if (e.key === ' ' && document.activeElement === document.body && UI.joined && !S?.wheel) { e.preventDefault(); if (UI.may()) Player.toggle(); }
});

const openDialog = id => { $(id).showModal(); if (S) UI.render(); };
on('btnChallenge', 'click', () => openDialog('dlgChallenge'));
on('btnSettings', 'click', () => { $('setName').value = Net.name; $('setSfx').value = Sfx.vol * 100; $('setVoice').value = UI.voice * 100; $('setKey').value = store.get('ytkey', ''); openDialog('dlgSettings'); });
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
on('dlgChallenge', 'close', () => { Face.testing = false; });

document.querySelectorAll('#modes input').forEach(r => r.addEventListener('change', () => Net.act('cfg', { mode: r.value })));
on('cfgHearts', 'input', e => Net.act('cfg', { hearts: e.target.value }));
on('cfgSens', 'input', e => Net.act('cfg', { sens: e.target.value }));
on('faceTest', 'click', () => {
  if (!Media.cam) return toast('Schalte zuerst deine Kamera ein.');
  Face.testing = !Face.testing; UI.meter();
});
on('faceCal', 'click', () => Face.calibrate());
on('punishForm', 'submit', e => { e.preventDefault(); Net.act('punishAdd', { text: $('punishInput').value }); $('punishInput').value = ''; });
on('wheelTest', 'click', () => Net.act('wheelOpen'));
on('gameToggle', 'click', () => { if (S.game?.active) Net.act('gameStop'); else { Net.act('gameStart'); $('dlgChallenge').close(); } });
on('wheelSpin', 'click', () => Net.act('wheelSpin'));
on('wheelClose', 'click', () => Net.act('wheelClose'));

on('setName', 'change', e => { const n = str(e.target.value, 20); if (n) { Net.name = n; store.set('name', n); Net.act('name', { name: n }); } });
on('setSfx', 'input', e => { Sfx.vol = e.target.value / 100; store.set('sfx', +e.target.value); });
on('setSfx', 'change', () => Sfx.hit());
on('setVoice', 'input', e => { UI.voice = e.target.value / 100; store.set('voice', +e.target.value); document.querySelectorAll('.tile video').forEach(v => (v.volume = UI.voice)); });
on('setLock', 'change', e => Net.act('lock', { on: e.target.checked }));
on('setKey', 'change', e => store.set('ytkey', e.target.value.trim()));
on('copyObs', 'click', () => copy(roomUrl() + '&obs=1', 'OBS-Link kopiert.'));

// Laufende Aktualisierung von Zeitleiste und Abgleich.
setInterval(() => {
  if (!UI.joined) return;
  Player.sync();
  const v = S?.video, d = v ? Player.view?.dur() || 0 : 0, t = v ? Math.min(videoPos(v), d || Infinity) : 0;
  if (!seeking) { $('cTime').textContent = fmt(t); $('cSeek').value = d ? t / d * 1000 : 0; }
  $('cDur').textContent = fmt(d);
}, 500);
document.addEventListener('pointerdown', () => Sfx.ctx && Sfx.init());

// ---------- Start ----------
(function boot() {
  const q = new URLSearchParams(location.search);
  const code = s => str(s, 80).toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
  let room = code(q.get('room'));
  if (typeof Peer === 'undefined') return UI.net('PeerJS konnte nicht geladen werden. Prüfe Internet und Werbeblocker und lade neu.');
  if (location.protocol === 'file:') UI.net('Bitte über eine Webadresse oder localhost öffnen, sonst fehlen Kamera und Videos.');

  if (q.has('obs') && room) { // Browser-Quelle in OBS: ohne Lobby, nur Anzeige
    document.body.classList.add('streamer', 'obs');
    document.body.classList.toggle('s-chat', q.get('chat') === '1');
    $('lobby').hidden = true;
    Sfx.init();
    return Net.start(room, 'OBS', 'obs');
  }

  $('lobbyName').value = store.get('name', '');
  const showRoom = () => {
    if (room) $('lobbyText').textContent = `Du trittst dem Raum ${room} bei.`;
    $('lobbyGo').textContent = room ? 'Beitreten' : 'Raum erstellen';
    $('lobbyOr').hidden = $('lobbyJoin').hidden = !!room;
  };
  showRoom();
  on('lobbyJoinBtn', 'click', () => {
    const raw = $('lobbyCode').value.trim();
    let c = raw;
    try { c = new URL(raw).searchParams.get('room') || ''; } catch { /* reiner Code */ }
    if (!code(c)) return toast('Gib einen Raum-Code oder Link ein.');
    room = code(c);
    showRoom();
    $('lobbyForm').requestSubmit();
    if (!$('lobbyName').value.trim()) $('lobbyName').focus();
  });
  on('lobbyForm', 'submit', async e => {
    e.preventDefault();
    const name = str($('lobbyName').value, 20);
    if (!name) return;
    store.set('name', name);
    if (!room) { room = rid(6); store.set('host_' + room, true); }
    history.replaceState(null, '', `?room=${room}`);
    Sfx.init();
    Face.start();
    $('lobby').hidden = true;
    Net.start(room, name, 'player');
    // Nacheinander fragen, damit eine Absage nicht beides verhindert.
    if ($('lobbyCam').checked) await Media.set('cam', true);
    if ($('lobbyMic').checked) await Media.set('mic', true);
  });
})();
