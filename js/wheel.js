// Glücksrad. Der Host würfelt das Ergebnis, alle zeigen dieselbe Drehung zur selben Zeit.
const Wheel = {
  raf: 0, drawn: '', done: false, shown: null,

  render() {
    const w = S?.wheel, box = $('wheel');
    if (!w) {
      box.hidden = true; this.shown = null; this.drawn = ''; cancelAnimationFrame(this.raf); this.raf = 0;
      return;
    }
    if (box.hidden) {
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      box.hidden = false;
      this.done = false; this.shown = null;
      $('wheelCanvas').style.transform = 'none';
      $('wheelResult').textContent = '';
      $('wheelResult').classList.remove('show');
    }
    const sig = JSON.stringify(w.items);
    if (sig !== this.drawn) { this.drawn = sig; this.draw(w.items); }
    $('wheelTitle').textContent = w.key ? `${w.label} hat keine Herzen mehr!` : w.label;
    const mine = w.key && heartKey(Net.pid) === w.key;
    $('wheelSpin').hidden = !!w.spin || Net.role === 'obs' || !(UI.may() || mine);
    $('wheelClose').hidden = !UI.may() || (!!w.spin && !this.done);
    $('wheelClose').textContent = w.spin ? 'Weiter' : 'Ohne Drehen schließen';
    if (!w.spin && $('wheelSpin').hidden) $('wheelResult').textContent = 'Gleich wird gedreht …';
    if (w.spin && this.shown !== w.spin.start) {
      this.shown = w.spin.start;
      $('wheelResult').textContent = '';
      cancelAnimationFrame(this.raf);
      this.last = -1;
      this.frame();
    }
  },

  frame() {
    const w = S?.wheel;
    if (!w?.spin) return;
    const { index, off, turns, start, dur } = w.spin, n = w.items.length, seg = 360 / n;
    const t = clamp((Net.now() - start) / dur, 0, 1), ease = 1 - (1 - t) ** 4;
    const angle = (turns * 360 - (index + off) * seg) * ease;
    $('wheelCanvas').style.transform = `rotate(${angle}deg)`;
    const at = Math.floor((((-angle % 360) + 360) % 360) / seg);
    if (at !== this.last && this.last >= 0 && Date.now() - (this.tickAt || 0) > 45) {
      this.tickAt = Date.now();
      Sfx.tick();
      const p = $('pointer');
      p.classList.remove('tick'); void p.offsetWidth; p.classList.add('tick');
    }
    this.last = at;
    if (t < 1) {
      // Verdeckte Tabs bekommen keine Animationsbilder, dort läuft es per Timer weiter.
      if (document.hidden) setTimeout(() => S?.wheel?.spin?.start === start && this.frame(), 300);
      else this.raf = requestAnimationFrame(() => this.frame());
      return;
    }
    this.done = true;
    $('wheelResult').textContent = w.items[index];
    $('wheelResult').classList.add('show');
    if (Net.now() - start - dur < 1500) Sfx.fanfare();
    this.render();
  },

  draw(items) {
    const c = $('wheelCanvas'), x = c.getContext('2d'), R = c.width / 2, n = items.length, seg = 2 * Math.PI / n;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, c.width, c.height);
    x.translate(R, R);
    const colors = [['#ff6600', '#0f0f0f'], ['#1c1c1c', '#ffffff'], ['#ffa566', '#0f0f0f'], ['#333333', '#ffffff']];
    items.forEach((text, i) => {
      let k = i % 4;
      if (i === n - 1 && k === 0) k = 2; // letztes Feld nie gleich wie das erste
      const a0 = i * seg - Math.PI / 2;
      x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, R - 12, a0, a0 + seg); x.closePath();
      x.fillStyle = colors[k][0]; x.fill();
      x.strokeStyle = '#0f0f0f'; x.lineWidth = 4; x.stroke();
      // Text läuft von außen nach innen und bricht auf bis zu drei Zeilen um.
      x.save();
      x.rotate(a0 + seg / 2);
      x.fillStyle = colors[k][1];
      x.textAlign = 'right'; x.textBaseline = 'middle';
      const width = R * .64;
      let size = Math.min(38, seg * R * .24), lines;
      for (; size > 13; size -= 1) {
        x.font = `700 ${size}px "Segoe UI", Roboto, sans-serif`;
        lines = this.wrap(x, text, width);
        const height = lines.length * size * 1.15;
        // Platz am inneren Textende: dort ist das Feld am schmalsten.
        const inner = R - 66 - Math.max(...lines.map(l => x.measureText(l).width));
        if (lines.length <= 3 && height < 2 * Math.tan(Math.min(seg, 2.8) / 2) * inner * 1.25) break;
      }
      lines.forEach((l, j) => x.fillText(l, R - 62, (j - (lines.length - 1) / 2) * size * 1.15));
      x.restore();
    });
    x.beginPath(); x.arc(0, 0, R - 8, 0, 7); x.strokeStyle = '#ff6600'; x.lineWidth = 14; x.stroke();
    x.beginPath(); x.arc(0, 0, R * .19, 0, 7); x.fillStyle = '#0f0f0f'; x.fill();
  },
  wrap(x, text, max) {
    const out = []; let line = '';
    for (const w of text.split(' ')) {
      const next = line ? line + ' ' + w : w;
      if (line && x.measureText(next).width > max) { out.push(line); line = w; } else line = next;
    }
    out.push(line);
    return out;
  },
};
