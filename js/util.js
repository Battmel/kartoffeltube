// Kleine Helfer: DOM, Icons, Speicher, Link-Erkennung, Soundeffekte.
const $ = id => document.getElementById(id);

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n && k !== 'list') n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.filter(k => k != null && k !== false));
  return n;
}

const ICONS = {
  play: 'M8 5v14l11-7z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  skip: 'M6 18l8.5-6L6 6zM16 6h2v12h-2z',
  vol: 'M3 9v6h4l5 5V4L7 9zM16.5 12A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z',
  mute: 'M3 9v6h4l5 5V4L7 9zM21 9.4L19.6 8 17 10.6 14.4 8 13 9.4l2.6 2.6-2.6 2.6 1.4 1.4 2.6-2.6 2.6 2.6 1.4-1.4-2.6-2.6z',
  full: 'M7 14H5v5h5v-2H7zM5 10h2V7h3V5H5zM17 17h-3v2h5v-5h-2zM14 5v2h3v3h2V5z',
  mic: 'M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM17 11a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1a7 7 0 0 0 6-6.9z',
  micoff: 'M15 11V5a3 3 0 0 0-6-.6l6 6zM17 11a5 5 0 0 1-.5 2.1l1.5 1.5c.6-1 1-2.300 1-3.600zM4.300 3L3 4.300l6 6V11a3 3 0 0 0 3.700 2.900l1.700 1.700A5 5 0 0 1 7 11H5a7 7 0 0 0 6 6.900V21h2v-3.100c.900-.100 1.800-.400 2.500-.800l4.200 4.200 1.300-1.300z',
  cam: 'M17 10.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.500l4 4v-11z',
  camoff: 'M21 6.500l-4 4V7a1 1 0 0 0-1-1H9.800L21 17.200zM3.300 2L2 3.300 4.700 6H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12c.200 0 .400-.100.500-.200l3.200 3.200 1.300-1.300z',
  heart: 'M12 21.350l-1.450-1.320C5.400 15.360 2 12.280 2 8.500 2 5.420 4.420 3 7.500 3c1.740 0 3.410.810 4.500 2.090C13.090 3.810 14.760 3 16.500 3 19.580 3 22 5.420 22 8.500c0 3.780-3.400 6.860-8.550 11.540z',
  link: 'M3.900 12A3.100 3.100 0 0 1 7 8.900h4V7H7a5 5 0 0 0 0 10h4v-1.900H7A3.100 3.100 0 0 1 3.900 12zM8 13h8v-2H8zM17 7h-4v1.900h4a3.100 3.100 0 0 1 0 6.200h-4V17h4a5 5 0 0 0 0-10z',
  x: 'M19 6.400L17.600 5 12 10.600 6.400 5 5 6.400l5.600 5.600L5 17.600 6.400 19l5.600-5.600 5.600 5.600 1.400-1.400-5.600-5.600z',
  up: 'M7.400 15.400L12 10.800l4.600 4.600L18 14l-6-6-6 6z',
  send: 'M2 21l21-9L2 3v7l15 2-15 2z',
  sliders: 'M4 7h9v2H4zM18 7h2v2h-2zM14 5h3v6h-3zM4 15h3v2H4zM12 15h8v2h-8zM8 13h3v6H8z',
  monitor: 'M3 4h18v13H3zM5 6v9h14V6zM8 19h8v2H8z',
  plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z',
  minus: 'M5 11h14v2H5z',
};
function icon(name) {
  const s = el('span', { class: 'ic' });
  s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="${name === 'monitor' ? 'evenodd' : 'nonzero'}" d="${ICONS[name]}"/></svg>`;
  return s;
}
document.querySelectorAll('i[data-icon]').forEach(i => i.replaceChildren(icon(i.dataset.icon).firstChild));

const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
function rid(len = 10) {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return [...crypto.getRandomValues(new Uint8Array(len))].map(b => abc[b % abc.length]).join('');
}
function fmt(s) {
  s = Math.max(0, Math.floor(num(s)));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
}
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('kt_' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('kt_' + k, JSON.stringify(v)); } catch { /* privater Modus */ } },
};
function toast(text, ms = 3500) {
  const t = el('div', { class: 'toast' }, text);
  $('toasts').append(t);
  setTimeout(() => t.remove(), ms);
}
async function copy(text, ok) {
  try { await navigator.clipboard.writeText(text); toast(ok); }
  catch { prompt('Zum Kopieren markieren:', text); }
}

// ---------- Links ----------
function parseLink(input) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  const seg = u.pathname.split('/').filter(Boolean);
  if (['youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host)) {
    let id, ratio = '16:9';
    if (host === 'youtu.be') id = seg[0];
    else if (['shorts', 'embed', 'live', 'v'].includes(seg[0])) { id = seg[1]; if (seg[0] === 'shorts') ratio = '9:16'; }
    else id = u.searchParams.get('v');
    if (!/^[\w-]{11}$/.test(id || '')) return null;
    const t = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(u.searchParams.get('t') || u.searchParams.get('start') || '');
    const pos = t ? num(t[1]) * 3600 + num(t[2]) * 60 + num(t[3]) : 0;
    return { src: 'yt', id, ratio, pos };
  }
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    const id = seg.find(s => /^\d{15,22}$/.test(s));
    return id ? { src: 'tt', id, ratio: '9:16', pos: 0 } : { src: 'tt', short: u.href, ratio: '9:16', pos: 0 };
  }
  return null;
}

// Titel holen und TikTok-Kurzlinks auflösen. Klappt das nicht, geht es ohne Titel weiter.
async function resolveVideo(v) {
  const page = v.short || (v.src === 'yt' ? `https://www.youtube.com/watch?v=${v.id}` : `https://www.tiktok.com/@_/video/${v.id}`);
  const api = v.src === 'yt' ? 'https://www.youtube.com/oembed?format=json&url=' : 'https://www.tiktok.com/oembed?url=';
  let d = {};
  try {
    const r = await fetch(api + encodeURIComponent(page), { signal: AbortSignal.timeout(6000) });
    if (r.ok) d = await r.json();
  } catch { /* ohne Titel weiter */ }
  const id = v.id || (/^\d{15,22}$/.test(d.embed_product_id || '') ? d.embed_product_id : null);
  if (!id) return null;
  const title = d.title || (d.author_name ? 'TikTok von ' + d.author_name : v.src === 'yt' ? 'YouTube-Video' : 'TikTok-Video');
  return { src: v.src, id, ratio: v.ratio, pos: v.pos, title: str(title, 140) };
}

// ---------- Soundeffekte, komplett im Browser erzeugt ----------
const Sfx = {
  ctx: null, vol: store.get('sfx', 60) / 100,
  init() {
    this.ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  },
  tone(freq, start, dur, { type = 'sine', gain = .3, to } = {}) {
    if (!this.ctx || !this.vol) return;
    const t = this.ctx.currentTime + start, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain * this.vol, t + .008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + dur + .02);
  },
  hit() { this.tone(520, 0, .16, { type: 'square', gain: .22, to: 260 }); this.tone(300, .15, .4, { type: 'sawtooth', gain: .28, to: 70 }); },
  out() { [392, 370, 349, 220].forEach((f, i) => this.tone(f, i * .22, i === 3 ? .8 : .2, { type: 'sawtooth', gain: .22 })); },
  tick() { this.tone(1500, 0, .035, { type: 'square', gain: .14, to: 900 }); },
  beep(last) { this.tone(last ? 1046 : 523, 0, last ? .5 : .15, { type: 'triangle', gain: .4 }); },
  fanfare() {
    [523, 659, 784].forEach((f, i) => this.tone(f, i * .12, .14, { type: 'triangle', gain: .4 }));
    [523, 659, 784, 1046].forEach(f => this.tone(f, .38, 1, { type: 'triangle', gain: .24 }));
  },
};
