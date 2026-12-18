import './styles.css';

/* ==========================================================================
   Small helpers
   ========================================================================== */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pad = (n, len) => String(n).padStart(len, '0');
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = window.matchMedia('(pointer: fine)').matches;
const reduced = reduceQuery.matches;
const motionOn = !reduced;

const root = document.documentElement;

/* Cubic-bezier -> easing function, for rAF-driven values (counters) */
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const curveX = (t) => ((ax * t + bx) * t + cx) * t;
  const curveY = (t) => ((ay * t + by) * t + cy) * t;
  const slopeX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    const target = clamp(x, 0, 1);
    let t = target;
    for (let i = 0; i < 8; i++) {
      const diff = curveX(t) - target;
      if (Math.abs(diff) < 1e-6) break;
      const d = slopeX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= diff / d;
    }
    return curveY(clamp(t, 0, 1));
  };
}
const expoOut = bezier(0.16, 1, 0.3, 1);

const cssEase = (ease) => (Array.isArray(ease) ? `cubic-bezier(${ease.join(',')})` : ease);
const toCssName = (prop) => prop.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());

/* ==========================================================================
   Web Animations wrapper (promises, commits the end state)
   ========================================================================== */
function play(el, frames, opts = {}) {
  const last = frames[frames.length - 1];
  const commit = () => {
    if (typeof last === 'string') { el.style.transform = last; return; }
    for (const prop in last) {
      let v = last[prop];
      if (prop === 'transform' && typeof v === 'string') { el.style.transform = v; continue; }
      el.style.setProperty(toCssName(prop), String(v));
    }
  };
  if (reduced || typeof el.animate !== 'function') {
    commit();
    return Promise.resolve();
  }
  const timing = {
    duration: Math.max(0, (opts.duration ?? 0.5) * 1000),
    delay: Math.max(0, (opts.delay ?? 0) * 1000),
    easing: cssEase(opts.ease ?? [0.22, 1, 0.36, 1]),
    fill: 'both'
  };
  let animation;
  try { animation = el.animate(frames, timing); }
  catch (err) { commit(); return Promise.resolve(); }
  return animation.finished
    .then(() => { try { animation.cancel(); } catch (e) {} commit(); })
    .catch(() => { try { animation.cancel(); } catch (e) {} commit(); });
}

const enterEase = [0.22, 1, 0.36, 1];
const exitEase = [0.65, 0, 0.35, 1];

/* ==========================================================================
   Tiny spring solver for tilt + magnetic buttons
   ========================================================================== */
const springRegistry = new WeakMap();
function spring(el, key, target, cfg, apply) {
  let store = springRegistry.get(el);
  if (!store) springRegistry.set(el, (store = {}));
  let st = store[key];
  if (!st) st = store[key] = { value: target, velocity: 0, raf: 0, last: 0 };
  st.target = target;
  st.cfg = cfg;
  st.apply = apply;
  if (st.raf) return;
  st.last = performance.now();
  const tick = (now) => {
    const dt = Math.min(0.032, (now - st.last) / 1000) || 0.016;
    st.last = now;
    const steps = Math.max(1, Math.round(dt * 240));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const accel = (st.target - st.value) * st.cfg.stiffness - st.velocity * st.cfg.damping;
      st.velocity += accel * h;
      st.value += st.velocity * h;
    }
    if (Math.abs(st.target - st.value) < 0.01 && Math.abs(st.velocity) < 0.02) {
      st.value = st.target;
      st.velocity = 0;
      st.raf = 0;
      st.apply(st.value);
      return;
    }
    st.apply(st.value);
    st.raf = requestAnimationFrame(tick);
  };
  st.raf = requestAnimationFrame(tick);
}

/* ==========================================================================
   Colour utilities (read CSS custom properties, pick readable label ink)
   ========================================================================== */
const readVar = (name) => getComputedStyle(root).getPropertyValue(name).trim();
function parseColor(color) {
  let hex = String(color).trim().replace('#', '');
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(hex)) return [255, 0, 0];
  const n = parseInt(hex, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const inkFor = (color) => {
  const [r, g, b] = parseColor(color);
  return r * 0.3 + g * 0.59 + b * 0.11 > 150 ? '#000' : '#fff';
};

/* ==========================================================================
   Static behaviour: portrait colour toggle
   ========================================================================== */
const pwrap = $('.pwrap');
if (pwrap) pwrap.addEventListener('click', () => pwrap.classList.toggle('color'));

/* ==========================================================================
   Agents: roster, cursor glyph, shared element factory
   ========================================================================== */
const ROSTER = [
  ['Route', '--y', 'path mapped'],
  ['Switch', '--b', 'trunk verified'],
  ['Scan', '--red', 'signal scan'],
  ['Patch', '--g', 'fix applied'],
  ['Harden', '--v', 'hardening pass'],
  ['Audit', '--c', 'audit trail'],
  ['Typeset', '--p', 'type set'],
  ['Palette', '--o', 'palette tuned'],
  ['Layout', '--ink', 'grid aligned'],
  ['Motion', '--y', 'easing curves'],
  ['QA', '--g', 'checks passed'],
  ['Deploy', '--red', 'deploy ready']
];

const BOOT_LOG_LINES = [
  ['recon', '--y', 'mapping layout grid'],
  ['palette', '--o', 'signal red #FF0000 locked'],
  ['harden', '--v', 'headers + CSP hardened'],
  ['typeset', '--red', 'JV CUSTODIO. set in Anton'],
  ['audit', '--c', '8 Cisco badges verified'],
  ['layout', '--ink', 'portrait rebuilt from {n} particles'],
  ['deploy', '--red', 'portfolio live — 200 OK']
];

const cursorSvg = (fill) => `<svg viewBox="0 0 14 16"><path d="M1 1v13l3.6-3.4 2.6 4.6 2.2-1.2-2.6-4.4H12z" fill="${fill}" stroke="#000" stroke-width="1"/></svg>`;

function makeAgent(name, color) {
  const ac = color || readVar('--red') || '#ff0000';
  const el = document.createElement('div');
  el.className = 'agent';
  el.style.setProperty('--ac', ac);
  el.style.setProperty('--at', inkFor(ac));
  el.innerHTML = cursorSvg(ac) + `<span>${esc(name)}</span>`;
  return el;
}

/* ==========================================================================
   Boot overlay: sample the hero portrait + headline into a particle swarm
   ========================================================================== */
const bootEl = $('#boot');
const swarmCanvas = $('#swarm');
const swarmCtx = swarmCanvas.getContext('2d');
let booting = false;
let stopBoot = null;
let bootToken = 0;
let announceScrollCheck = () => {};

function sampleScene() {
  const W = innerWidth, H = innerHeight;
  const narrow = W < 700;
  const maxPortrait = narrow ? 1300 : 2800;
  const maxText = narrow ? 700 : 1600;
  const out = [];

  const portrait = $('#portrait');
  if (portrait) {
    const rect = portrait.getBoundingClientRect();
    try {
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      const off = document.createElement('canvas');
      off.width = w; off.height = h;
      const c2d = off.getContext('2d', { willReadFrequently: true });
      c2d.drawImage(portrait, 0, 0, w, h);
      const data = c2d.getImageData(0, 0, w, h).data;
      const step = Math.max(4, Math.round(Math.sqrt((w * h * 0.5) / maxPortrait)));
      const size = Math.max(1.8, step * 0.46);
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const idx = (y * w + x) * 4;
          if (data[idx + 3] < 140) continue;
          const rel = y / h;
          if (rel > 0.66 && Math.random() < (rel - 0.66) * 3) continue;
          const py = rect.top + y;
          if (py < -20 || py > H + 20) continue;
          const lum = data[idx] * 0.3 + data[idx + 1] * 0.59 + data[idx + 2] * 0.11;
          const shade = Math.min(255, Math.max(52, lum * 1.1));
          const accent = Math.random() < 0.06;
          out.push({
            tx: rect.left + x + (Math.random() - 0.5) * step * 0.3,
            ty: py + (Math.random() - 0.5) * step * 0.3,
            color: accent ? [255, 0, 0] : [shade, shade * 0.97, shade * 0.95],
            text: false,
            sz: size
          });
        }
      }
    } catch (err) { /* sampling is best-effort */ }
  }

  const nameEl = $('#name');
  if (nameEl) {
    const box = nameEl.getBoundingClientRect();
    if (box.top < H && box.bottom > 0) {
      const originX = box.left - 60;
      const originY = box.top - 60;
      const cw = Math.round(box.width) + 120;
      const ch = Math.round(box.height) + 120;
      const off = document.createElement('canvas');
      off.width = cw; off.height = ch;
      const c2d = off.getContext('2d', { willReadFrequently: true });
      const rangeBox = (node) => { const r = document.createRange(); r.selectNodeContents(node); return r.getBoundingClientRect(); };
      const lines = $$('.ln', nameEl);
      for (const line of lines) {
        if (!line.firstChild) continue;
        const cs = getComputedStyle(line);
        c2d.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        if ('letterSpacing' in c2d) c2d.letterSpacing = cs.letterSpacing;
        c2d.textBaseline = 'alphabetic';
        const textNode = line.firstChild;
        const upper = textNode.textContent.toUpperCase();
        const metrics = c2d.measureText(upper);
        const tb = rangeBox(textNode);
        const baseline = tb.top - originY + (metrics.fontBoundingBoxAscent || metrics.actualBoundingBoxAscent);
        c2d.fillStyle = '#f4f4f4';
        c2d.fillText(upper, tb.left - originX, baseline);
        const redDot = $('i', line);
        if (redDot) {
          const db = rangeBox(redDot);
          c2d.fillStyle = '#ff0000';
          c2d.fillText('.', db.left - originX, baseline);
        }
      }
      c2d.letterSpacing = '0px';
      const pixels = c2d.getImageData(0, 0, cw, ch).data;
      let hits = 0;
      for (let a = 3; a < pixels.length; a += 16) if (pixels[a] > 128) hits++;
      const cell = Math.max(3, Math.round(Math.sqrt((hits * 4) / maxText)));
      const dot = Math.max(1.8, cell * 0.62);
      for (let y = 0; y < ch; y += cell) {
        for (let x = 0; x < cw; x += cell) {
          const idx = (y * cw + x) * 4;
          if (pixels[idx + 3] < 128) continue;
          out.push({
            tx: originX + x + (cell - dot) / 2,
            ty: originY + y + (cell - dot) / 2,
            color: [pixels[idx], pixels[idx + 1], pixels[idx + 2]],
            text: true,
            sz: dot
          });
        }
      }
    }
  }

  const limit = maxPortrait + maxText;
  for (let t = out.length - 1; t > 0 && t >= out.length - limit; t--) {
    const j = Math.floor(Math.random() * (t + 1));
    [out[t], out[j]] = [out[j], out[t]];
  }
  return out.length > limit ? out.slice(out.length - limit) : out;
}

const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

function startBoot() {
  return new Promise((resolve) => {
    booting = true;
    bootToken += 1;
    const token = bootToken;
    window.__bootOK = 1;
    root.classList.add('booting');

    const hud = $('.boot-hud');
    const logEl = $('#bootLog');
    const skipBtn = $('#skip');
    const pctEl = $('#bootPct');
    const bootAgents = $('#bootAgents');
    const agentsLayer = $('#agents');

    bootEl.style.display = 'block';
    bootEl.style.opacity = '1';
    bootEl.style.backgroundColor = '';
    swarmCanvas.style.opacity = '1';
    agentsLayer.innerHTML = '';
    $$('.sel').forEach((n) => n.remove());
    [hud, logEl, skipBtn].forEach((n) => { if (n) n.style.opacity = '1'; });
    logEl.innerHTML = '';
    pctEl.textContent = '000';

    const W = innerWidth, H = innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    swarmCanvas.width = W * dpr;
    swarmCanvas.height = H * dpr;
    swarmCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const targets = sampleScene();
    const palette = ROSTER.map((a) => parseColor(readVar(a[1]) || '#ff0000'));
    const cx = W * 0.5, cy = H * 0.5;
    const dots = targets.map((p, idx) => {
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.max(W, H) * (0.35 + Math.random() * 0.5);
      const from = palette[idx % palette.length];
      const dx = p.tx - cx, dy = p.ty - cy;
      return {
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius,
        vx: 0, vy: 0,
        tx: p.tx, ty: p.ty,
        from, to: p.color,
        delay: (p.text ? 0.3 : 0) + Math.random() * 0.7 + Math.hypot(dx, dy) / Math.max(W, H) * 0.25,
        sz: p.sz
      };
    });

    const followers = ROSTER.map((entry, t) => {
      const el = makeAgent(entry[0]);
      el.style.transform = '';
      bootAgents.appendChild(el);
      const dot = dots[(t * 97) % Math.max(1, dots.length)] || { x: cx, y: cy, tx: cx, ty: cy };
      return { el, dot };
    });

    const total = BOOT_LOG_LINES.length;
    const span = 3.5;
    const started = performance.now();
    let logIndex = 0;
    let rafId = 0;
    let finished = false;

    const revealLogs = (progress) => {
      const want = Math.min(total, Math.floor(progress / span * total) + 1);
      while (logIndex < want) {
        const [who, colorVar, text] = BOOT_LOG_LINES[logIndex];
        const li = document.createElement('li');
        const body = text.replace('{n}', dots.length.toLocaleString('en-US'));
        li.innerHTML = `<i style="color:var(${colorVar})">[${who}]</i> ${esc(body)} <span class="ok">✓</span>`;
        logEl.appendChild(li);
        logIndex += 1;
      }
    };

    const complete = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(rafId);
      stopBoot = null;

      swarmCtx.setTransform(1, 0, 0, 1, 0, 0);
      swarmCtx.clearRect(0, 0, swarmCanvas.width, swarmCanvas.height);
      swarmCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const d of dots) {
        d.x = d.tx; d.y = d.ty;
        swarmCtx.fillStyle = rgb(d.to);
        swarmCtx.fillRect(d.x, d.y, d.sz, d.sz);
      }
      pctEl.textContent = '100';
      followers.forEach((f) => { f.el.style.transform = `translate(${f.dot.tx}px,${f.dot.ty}px)`; });

      heroReveal();
      followers.forEach((f) => agentsLayer.appendChild(f.el));
      heroAgentsFly(token);

      play(hud, [{ opacity: 1 }, { opacity: 0 }], { duration: 0.8 });
      play(logEl, [{ opacity: 1 }, { opacity: 0 }], { duration: 0.8 });
      play(skipBtn, [{ opacity: 1 }, { opacity: 0 }], { duration: 0.8 });
      play(bootEl, [{ backgroundColor: 'rgba(0,0,0,1)' }, { backgroundColor: 'rgba(0,0,0,0)' }], { duration: 1.3, ease: [0.65, 0, 0.35, 1] });

      const fadeStart = performance.now();
      const fade = () => {
        if (token !== bootToken) return;
        const t = (performance.now() - fadeStart) / 1000;
        if (t > 1.35) return;
        swarmCtx.clearRect(0, 0, W, H);
        swarmCtx.globalAlpha = Math.max(0, 1 - t / 1.25);
        const shrink = Math.max(0.35, 1 - t * 0.5);
        for (const d of dots) {
          const s = d.sz * shrink;
          swarmCtx.fillStyle = rgb(d.to);
          swarmCtx.fillRect(d.tx + (d.sz - s) / 2, d.ty + (d.sz - s) / 2, s, s);
        }
        swarmCtx.globalAlpha = 1;
        requestAnimationFrame(fade);
      };
      requestAnimationFrame(fade);

      setTimeout(() => {
        if (token !== bootToken) return;
        bootEl.style.display = 'none';
        swarmCtx.clearRect(0, 0, W, H);
        root.classList.remove('booting');
        booting = false;
        resolve();
        announceScrollCheck();
      }, 1400);
    };
    stopBoot = complete;

    const frame = (now) => {
      if (finished || token !== bootToken) return;
      const t = (now - started) / 1000;
      if (t < 2) {
        swarmCtx.fillStyle = 'rgba(0,0,0,0.16)';
        swarmCtx.fillRect(0, 0, W, H);
      } else {
        swarmCtx.clearRect(0, 0, W, H);
      }
      for (const d of dots) {
        const k = (t - 0.7 - d.delay) / 1.4;
        if (k <= 0) {
          const dx = d.x - cx, dy = d.y - cy, r = Math.hypot(dx, dy) + 1;
          d.vx += (-dy / r) * 0.55 + (Math.random() - 0.5) * 0.7 - dx * 0.0016;
          d.vy += (dx / r) * 0.55 + (Math.random() - 0.5) * 0.7 - dy * 0.0016;
          d.vx *= 0.95; d.vy *= 0.95;
        } else {
          const pull = k < 1 ? 0.035 + k * 0.045 : 0.12;
          d.vx += (d.tx - d.x) * pull; d.vy += (d.ty - d.y) * pull;
          d.vx *= 0.8; d.vy *= 0.8;
        }
        d.x += d.vx; d.y += d.vy;
        const mix = clamp(k * 1.2, 0, 1);
        const col = mix <= 0 ? d.from : [
          Math.round(d.from[0] + (d.to[0] - d.from[0]) * mix),
          Math.round(d.from[1] + (d.to[1] - d.from[1]) * mix),
          Math.round(d.from[2] + (d.to[2] - d.from[2]) * mix)
        ];
        swarmCtx.fillStyle = rgb(col);
        swarmCtx.fillRect(d.x, d.y, d.sz, d.sz);
      }
      followers.forEach((f) => { f.el.style.transform = `translate(${f.dot.x}px,${f.dot.y}px)`; });
      revealLogs(t);
      pctEl.textContent = pad(Math.min(100, Math.round(t / span * 100)), 3);
      if (t < span) rafId = requestAnimationFrame(frame);
      else complete();
    };
    rafId = requestAnimationFrame(frame);
  });
}

const skipBtnEl = $('#skip');
if (skipBtnEl) skipBtnEl.addEventListener('click', () => { if (booting && stopBoot) stopBoot(); });
window.addEventListener('keydown', (e) => {
  if (booting && (e.key === 'Escape' || e.key === 'Enter') && stopBoot) stopBoot();
});

/* ==========================================================================
   Hero: reveal, counters, decrypt, agent pass
   ========================================================================== */
const HERO_TARGETS = [
  ['#name', 'Headline', 'aligned'],
  ['.pwrap', 'Portrait', 'rebuilt'],
  ['.role', 'Role', 'set'],
  ['.stats', 'Stats', 'counted'],
  ['.ctas', 'CTA', 'snapped'],
  ['.nav', 'Nav', 'pinned'],
  ['.hello', 'Greeting', 'placed'],
  ['.bgwrap', 'Backdrop', 'layered'],
  ['.meta', 'Meta', 'spaced'],
  ['.stats div:last-child', 'Subjects', 'counted'],
  ['.hero-copy p:not(.hello):not(.role)', 'Copy', 'kerned']
];

function pageBox(el) {
  const r = el.getBoundingClientRect();
  return { left: r.left + scrollX, top: r.top + scrollY, width: r.width, height: r.height, right: r.right + scrollX, bottom: r.bottom + scrollY };
}

function showSel(target, color, caption, holdMs = 1000) {
  const box = pageBox(target);
  if (box.width < 2 || box.height < 2) return;
  const sel = document.createElement('div');
  sel.className = 'sel' + (caption ? '' : ' dim');
  sel.style.setProperty('--ac', color);
  sel.style.setProperty('--at', inkFor(color));
  sel.style.left = (box.left - 3) + 'px';
  sel.style.top = (box.top - 3) + 'px';
  sel.style.width = (box.width + 6) + 'px';
  sel.style.height = (box.height + 6) + 'px';
  sel.innerHTML = `<b>${caption ? esc(caption) + ' · ' : ''}${Math.round(box.width)} × ${Math.round(box.height)}${caption ? ' ✓' : ''}</b><i></i><i></i><i></i><i></i>`;
  $('#agents').appendChild(sel);
  play(sel, [{ opacity: 0, transform: 'scale(1.03)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 0.35, ease: [0.22, 1, 0.36, 1] });
  setTimeout(() => {
    play(sel, [{ opacity: 1 }, { opacity: 0 }], { duration: 0.45 }).then(() => sel.remove());
  }, holdMs);
}

const DECRYPT_GLYPHS = '!<>-_\\/[]{}—=+*^?#01ABCDEFX';

function decryptText(el) {
  if (reduced) return;
  const text = el.dataset.text || (el.dataset.text = el.textContent);
  const totalFrames = Math.max(14, text.length * 1.6);
  let frame = 0;
  const tick = () => {
    frame += 1;
    const reveal = frame / totalFrames * text.length;
    if (frame < totalFrames) {
      el.textContent = text.split('').map((ch, i) => {
        if (ch === ' ') return ' ';
        if (i < reveal) return ch;
        return DECRYPT_GLYPHS[Math.floor(Math.random() * DECRYPT_GLYPHS.length)];
      }).join('');
      requestAnimationFrame(tick);
    } else {
      el.textContent = text;
    }
  };
  tick();
}

function countUp(el) {
  const target = +el.dataset.count;
  const width = +el.dataset.pad || 1;
  const dec = +(el.dataset.dec || 0);
  const fmt = (v) => (dec ? v.toFixed(dec) : pad(Math.round(v), width));
  if (!motionOn) { el.textContent = fmt(target); return; }
  const duration = 2400;
  const start = performance.now();
  const tick = (now) => {
    const p = clamp((now - start) / duration, 0, 1);
    el.textContent = fmt(target * expoOut(p));
    if (p < 1) requestAnimationFrame(tick);
    else el.textContent = fmt(target);
  };
  requestAnimationFrame(tick);
}

function heroAnimatedEls() {
  return $$('[data-in]').concat($$('.ln'), [$('#portrait'), $('[data-in-bg]')]).filter(Boolean);
}

function hideHero() {
  if (reduced) return;
  heroAnimatedEls().forEach((el) => { el.style.opacity = '0'; });
}

function heroReveal() {
  const home = $('#home');
  if (!motionOn) {
    heroAnimatedEls().forEach((el) => { el.style.opacity = '1'; });
    home.classList.add('ready');
    $$('.hero [data-count]').forEach(countUp);
    return;
  }
  $$('.ln').forEach((el, i) => {
    play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 1.1, delay: 0.15 + i * 0.12, ease: 'ease-in-out' });
  });
  play($('#portrait'), [{ opacity: 0 }, { opacity: 1 }], { duration: 1.3, ease: 'ease-in-out' });
  play($('[data-in-bg]'), [{ opacity: 0 }, { opacity: 1 }], { duration: 1.6, delay: 0.2, ease: 'ease-in-out' });
  $$('[data-in]').forEach((el, i) => {
    play(el, [
      { opacity: 0, transform: 'translateY(30px)', filter: 'blur(6px)' },
      { opacity: 1, transform: 'translateY(0px)', filter: 'blur(0px)' }
    ], { duration: 1.3, delay: 0.3 + i * 0.14, ease: enterEase });
  });
  setTimeout(() => home.classList.add('ready'), 2600);
  $$('.hero [data-count]').forEach(countUp);
  $$('.hero [data-decrypt]').forEach((el, i) => setTimeout(() => decryptText(el), 600 + i * 300));
}

function heroAgentsFly(token) {
  if (!motionOn) return;
  const layer = $('#agents');
  if (!layer) return;
  const count = innerWidth < 700 ? 6 : 12;
  const existing = $$('.agent', layer);
  existing.forEach((el) => {
    const r = el.getBoundingClientRect();
    el._startX = r.left + scrollX;
    el._startY = r.top + scrollY;
    el.remove();
  });

  const run = [];
  for (let i = 0; i < count; i++) {
    const [name, colorVar] = ROSTER[i % ROSTER.length];
    const color = readVar(colorVar) || '#ff0000';
    const el = existing[i] || makeAgent(name, color);
    el.style.opacity = '1';
    el.style.transform = `translate(${el._startX ?? -40}px,${el._startY ?? -40}px)`;
    run.push({ el, color, x: el._startX ?? -40, y: el._startY ?? -40 });
  }

  const fadeAgent = (ag) => {
    if (token !== bootToken) return;
    play(ag.el, [
      { opacity: 1, transform: `translate(${ag.x}px,${ag.y}px) scale(1)` },
      { opacity: 0, transform: `translate(${ag.x}px,${ag.y - 18}px) scale(.7)` }
    ], { duration: 0.55, ease: exitEase }).then(() => { if (token === bootToken) ag.el.remove(); });
  };

  run.forEach((ag, i) => {
    const target = HERO_TARGETS[i % HERO_TARGETS.length];
    setTimeout(() => {
      if (token !== bootToken) return;
      layer.appendChild(ag.el);
      ag.el.style.transform = `translate(${ag.x}px,${ag.y}px)`;
      const targetEl = $(target[0]);
      if (!targetEl) { fadeAgent(ag); return; }
      const box = pageBox(targetEl);
      const above = Math.random() < 0.6;
      const tx = Math.max(8, Math.min(innerWidth - 120, box.left + box.width * (0.15 + Math.random() * 0.7)));
      const ty = Math.max(56, above ? box.top - 26 : box.bottom + 6);
      play(ag.el, [
        { transform: `translate(${ag.x}px,${ag.y}px)` },
        { transform: `translate(${tx}px,${ty}px)` }
      ], { duration: 0.75, ease: [0.45, 0.05, 0.25, 1] }).then(() => {
        if (token !== bootToken) return;
        ag.x = tx; ag.y = ty;
        ag.el.style.transform = `translate(${tx}px,${ty}px)`;
        showSel(targetEl, ag.color, `${target[1]} ${target[2]}`, 1000);
        setTimeout(() => fadeAgent(ag), 800);
      });
    }, 180 + i * 130);
  });

  setTimeout(() => {
    if (token === bootToken) layer.innerHTML = '';
  }, 4600);
}

/* Keep the giant BSIT backdrop tucked between the headline and the stats */
const rightEdgeOf = (node) => {
  const range = document.createRange();
  range.selectNodeContents(node);
  return range.getBoundingClientRect().right;
};

function placeBackdrop() {
  const home = $('#home');
  if (!home) return;
  home.style.removeProperty('--bw');
  home.style.removeProperty('--cx');
  home.style.removeProperty('--bt');
  if (innerWidth <= 900) return;

  const heroRect = home.getBoundingClientRect();
  const nameRight = Math.max(...$$('#name .ln, .hero-copy .hello').map(rightEdgeOf)) - heroRect.left;
  const statsLeft = $('.stats').getBoundingClientRect().left - heroRect.left;
  const word = $('.bgword');
  const baseSize = parseFloat(getComputedStyle(word).fontSize);
  const ratio = word.getBoundingClientRect().width / baseSize;
  const gap = Math.min(170, Math.max(100, innerWidth * 0.08));
  const padSide = Math.max(44, innerWidth * 0.04);
  const span = statsLeft - nameRight;
  let wordW = ratio * baseSize;

  if (wordW + gap + padSide > span) {
    const fitted = Math.max(90, (span - gap - padSide) / ratio);
    home.style.setProperty('--bw', fitted + 'px');
    wordW = ratio * fitted;
  }
  const slack = Math.max(0, span - wordW - gap - padSide);
  home.style.setProperty('--cx', nameRight + gap + slack / 2 + wordW / 2 + 'px');

  const lineRects = $$('#name .ln').map((el) => el.getBoundingClientRect());
  const middle = ((lineRects[0].top + lineRects[lineRects.length - 1].bottom) / 2) - heroRect.top;
  const wordH = word.offsetHeight;
  home.style.setProperty('--bt', Math.max(40, middle - wordH / 2) + 'px');
}

/* ==========================================================================
   Scroll reveal: layered elements animated by roaming agent teams
   ========================================================================== */
const LAYER_SELECTOR = [
  '.marquee', '.band .kick', '.band .h2', '.band .lede', '.tally', '.jhead .arrows',
  '.feat>.card', '.feat .top', '.feat h3', '.feat .issuer', '.km', '.term', '.cert-row',
  '.gauge', '.tabs', '.group>h3', '.cred', '.ach h4', '.ach .sub', '.ach ul', '.lab>.card',
  '.lab .top', '.lab h3', '.lab .issuer', '.window', '.proj', '.proj .num', '.proj h3',
  '.proj .role2', '.proj>div>p', '.proj ul', '.proj .link', '.mock', '.about .txt p',
  '.aboutpic', '.kit>.card', '.kit h4', '.pills', '.rail', '.mail', '.contact .phone', '.foot'
].join(',');

const MASK_SELECTOR = [
  '.band .kick', '.band .h2', '.band .lede', '.feat h3', '.feat .issuer', '.group>h3',
  '.ach h4', '.ach .sub', '.lab h3', '.lab .issuer', '.proj h3', '.proj>div>p',
  '.about .txt p', '.kit h4'
].join(',');

const GROUP_CHILDREN = {
  '.km': 'li',
  '.ach ul': 'li',
  '.proj ul': 'li',
  '.pills': 'span',
  '.rail': '.stop',
  '.tabs': 'button',
  '.mail': ':scope>*',
  '.foot': 'span'
};

let layers = [];
let sections = [];
let teamRound = 0;
let teamToken = 0;

const inSight = (r) => r.width > 0 && r.height > 0 && r.top < innerHeight * 0.94 && r.bottom > 56;

function setupLayers() {
  layers = $$(LAYER_SELECTOR);
  sections = [];
  layers.forEach((layer) => {
    layer._built = false;
    layer._claimed = false;
    layer._seen = 0;
    layer._sec = null;
    layer.style.clipPath = '';
    layer.style.opacity = motionOn ? '0' : '1';
    if (!motionOn) return;
    const sec = layer.closest('section.band, .marquee, .foot');
    if (!sec) return;
    if (!sec._layers) {
      sec._layers = [];
      sec._team = null;
      sec._done = false;
      sections.push(sec);
    }
    sec._layers.push(layer);
    layer._sec = sec;
  });
}

/* ---- terminal typing ---- */
const TERM_LINES = [
  ['$ ', './netacad --badges --verify'],
  ['[+] ', 'networking ...... basics → devices → addressing ✓ 3/3'],
  ['[+] ', 'linux & os ...... unhatched → essentials → os basics ✓ 3/3'],
  ['[+] ', 'hardware & iot .. computer hardware → intro to iot ✓ 2/2'],
  ['[+] ', 'latest .......... network addressing & basic troubleshooting'],
  ['[+] ', 'issued .......... Oct 17, 2026'],
  ['[+] ', 'result .......... 8/8 badges verified']
];
const termEl = $('#term');
const termCursor = '<span style="color:var(--red)">▍</span>';

function renderTermFinal() {
  if (!termEl) return;
  termEl.innerHTML = TERM_LINES.map(([pfx, body], i) => (
    `<span class="${i ? 'p' : 'k'}">${esc(pfx)}</span>${esc(body)}${i === TERM_LINES.length - 1 ? termCursor : ''}`
  )).join('\n');
}

function typeTerm() {
  if (!termEl || termEl.dataset.done) return;
  termEl.dataset.done = '1';
  if (!motionOn) { renderTermFinal(); return; }
  let lineIdx = 0;
  let chars = 0;
  const finishedLines = [];
  const step = () => {
    if (lineIdx >= TERM_LINES.length) return;
    const [pfx, body] = TERM_LINES[lineIdx];
    const cls = lineIdx ? 'p' : 'k';
    chars += lineIdx ? 3 : 2;
    const shown = body.slice(0, chars);
    termEl.innerHTML = finishedLines.concat(`<span class="${cls}">${esc(pfx)}</span>${esc(shown)}${termCursor}`).join('\n');
    if (chars >= body.length) {
      finishedLines.push(`<span class="${cls}">${esc(pfx)}</span>${esc(body)}`);
      const wasFirst = lineIdx === 0;
      lineIdx += 1;
      chars = 0;
      setTimeout(step, wasFirst ? 260 : 110);
    } else {
      setTimeout(step, 16);
    }
  };
  step();
}

/* ---- score gauge ---- */
const ARC_LEN = 314.16;
const ARC_FULL = 97.73;
function animateGauge() {
  const arc = $('#arc');
  if (!arc) return;
  if (!motionOn) {
    arc.style.strokeDashoffset = String(ARC_FULL);
    arc.setAttribute('stroke-dashoffset', String(ARC_FULL));
    return;
  }
  arc.style.removeProperty('stroke-dashoffset');
  play(arc, [{ strokeDashoffset: ARC_LEN }, { strokeDashoffset: ARC_FULL }], { duration: 1.3, ease: [0.16, 1, 0.3, 1] }).then(() => {
    arc.removeAttribute('style');
    arc.setAttribute('stroke-dashoffset', String(ARC_FULL));
  });
}

function runInnerEffects(node) {
  const scoped = [node, ...$$('*', node)];
  scoped.forEach((el) => {
    if (el.matches && el.matches('[data-decrypt]')) decryptText(el);
    if (el.matches && el.matches('[data-count]')) countUp(el);
  });
  if (node.matches('.window')) {
    const fill = $('.fill', node);
    if (fill) {
      const pct = (+fill.dataset.p * 100).toFixed(1) + '%';
      if (motionOn) play(fill, [{ width: '0%' }, { width: pct }], { duration: 1.1, ease: [0.16, 1, 0.3, 1] });
      else fill.style.width = pct;
    }
  }
  if (node.matches('.gauge')) animateGauge();
  if (node.matches('.term')) typeTerm();
}

function buildLayer(layer, agent) {
  if (!layer || layer._built) return;
  layer._built = true;
  if (agent) showSel(layer, agent.color, '', 900);

  const groupKey = Object.keys(GROUP_CHILDREN).find((sel) => layer.matches(sel));
  if (groupKey) {
    layer.style.opacity = '1';
    if (motionOn) {
      const kids = $$(GROUP_CHILDREN[groupKey], layer);
      kids.forEach((kid) => { kid.style.opacity = '0'; });
      kids.forEach((kid, i) => {
        play(kid, [
          { opacity: 0, transform: 'translateY(14px)', filter: 'blur(5px)' },
          { opacity: 1, transform: 'translateY(0px)', filter: 'blur(0px)' }
        ], { duration: 0.7, delay: i * 0.07, ease: enterEase });
      });
      if (groupKey === '.km') {
        kids.forEach((kid, i) => setTimeout(() => kid.classList.add('done'), i * 70 + 200));
      }
    }
  } else if (motionOn && layer.matches(MASK_SELECTOR)) {
    play(layer, [
      { opacity: 0, clipPath: 'inset(-8% 100% -8% 0)' },
      { opacity: 1, clipPath: 'inset(-8% 0% -8% 0)' }
    ], { duration: 0.75, ease: [0.77, 0, 0.18, 1] }).then(() => { layer.style.clipPath = 'none'; });
  } else if (motionOn) {
    play(layer, [
      { opacity: 0, transform: 'scale(.97)', filter: 'blur(6px)' },
      { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' }
    ], { duration: 0.7, ease: enterEase });
  }
  runInnerEffects(layer);
}

/* ---- roaming teams ---- */
function pickOpenLayer(agent, sec) {
  const nearby = [];
  const rest = [];
  for (const layer of sec._layers) {
    if (layer._built || layer._claimed) continue;
    const r = layer.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    (inSight(r) ? nearby : rest).push([layer, r]);
  }
  const pool = (nearby.length ? nearby : rest).slice(0, 3);
  if (!pool.length) return null;
  const ax = agent.x - scrollX;
  const ay = agent.y - scrollY;
  pool.sort((a, b) => Math.hypot(a[1].left - ax, a[1].top - ay) - Math.hypot(b[1].left - ax, b[1].top - ay));
  return pool[0][0];
}

function retireAgent(sec, agent) {
  agent.gone = true;
  play(agent.el, [
    { opacity: 1, transform: `translate(${agent.x}px,${agent.y}px) scale(1)` },
    { opacity: 0, transform: `translate(${agent.x}px,${agent.y}px) scale(.7)` }
  ], { duration: 0.5, ease: exitEase }).then(() => agent.el.remove());
  if (sec._team && sec._team.every((a) => a.gone)) sec._done = true;
}

function flyAgent(sec, agent, token) {
  if (token !== teamToken || booting) return;
  const layer = pickOpenLayer(agent, sec);
  if (!layer) { retireAgent(sec, agent); return; }
  layer._claimed = true;
  const box = pageBox(layer);
  const tx = Math.max(4, Math.min(innerWidth - 110, box.left + Math.min(box.width - 12, 16 + Math.random() * Math.max(8, box.width * 0.6))));
  const ty = box.top + Math.min(box.height - 6, 8 + Math.random() * Math.max(4, box.height * 0.4));
  const duration = Math.min(0.8, Math.max(0.38, Math.hypot(tx - agent.x, ty - agent.y) / 1100));
  agent.anim = play(agent.el, [
    { transform: `translate(${agent.x}px,${agent.y}px)` },
    { transform: `translate(${tx}px,${ty}px)` }
  ], { duration, ease: [0.45, 0.05, 0.25, 1] });
  agent.anim.then(() => {
    if (token !== teamToken) return;
    agent.x = tx; agent.y = ty;
    agent.el.style.transform = `translate(${tx}px,${ty}px)`;
    if (booting) return;
    setTimeout(() => {
      if (token !== teamToken) return;
      buildLayer(layer, agent);
      setTimeout(() => flyAgent(sec, agent, token), 300 + Math.random() * 150);
    }, 80);
  });
}

function spawnTeam(sec) {
  const token = teamToken;
  const size = innerWidth < 700 ? 3 : 6;
  const offset = (teamRound++ * 5) % ROSTER.length;
  const team = [];
  for (let t = 0; t < size; t++) {
    const [name, colorVar] = ROSTER[(offset + t) % ROSTER.length];
    const color = readVar(colorVar) || '#ff0000';
    const el = makeAgent(name, color);
    const startX = Math.random() < 0.5 ? -30 : innerWidth + 10;
    const startY = scrollY + innerHeight * (0.2 + Math.random() * 0.6);
    const agent = { el, color, x: startX, y: startY, gone: false, anim: null };
    el.style.transform = `translate(${startX}px,${startY}px) scale(.7)`;
    el.style.opacity = '0';
    $('#agents').appendChild(el);
    play(el, [
      { opacity: 0, transform: `translate(${startX}px,${startY}px) scale(.7)` },
      { opacity: 1, transform: `translate(${startX}px,${startY}px) scale(1)` }
    ], { duration: 0.4 });
    team.push(agent);
    setTimeout(() => { if (token === teamToken) flyAgent(sec, agent, token); }, t * 110);
  }
  sec._team = team;
  sec._done = false;
}

function checkSections() {
  if (booting || !motionOn) return;
  for (const sec of sections) {
    if (sec._team || sec._done) continue;
    if (sec._layers.some((layer) => !layer._built && inSight(layer.getBoundingClientRect()))) spawnTeam(sec);
  }
}

function sweepUnbuilt() {
  if (booting || !motionOn) return;
  const now = performance.now();
  for (const layer of layers) {
    if (layer._built) continue;
    const r = layer.getBoundingClientRect();
    if (inSight(r)) {
      if (!layer._seen) layer._seen = now;
      else if (now - layer._seen > 4000) buildLayer(layer, null);
    } else {
      layer._seen = 0;
      const sec = layer._sec;
      if (r.bottom < 0 && r.height > 0 && !layer._claimed && !(sec && sec._team && !sec._done)) buildLayer(layer, null);
    }
  }
}

/* ==========================================================================
   Credential tabs
   ========================================================================== */
const tabsEl = $('#tabs');
if (tabsEl) {
  tabsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const filter = btn.dataset.f;
    $$('#tabs button').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
    $$('#groups .group').forEach((group) => {
      const show = filter === 'all' || group.dataset.g === filter;
      if (!show) { group.hidden = true; return; }
      if (!group.hidden) return;
      group.hidden = false;
      if (!motionOn) return;
      play(group, [
        { opacity: 0, transform: 'translateY(16px)' },
        { opacity: 1, transform: 'translateY(0px)' }
      ], { duration: 0.45 });
      setTimeout(() => {
        $$(LAYER_SELECTOR, group).forEach((layer) => { if (!layer._built) buildLayer(layer, null); });
      }, 120);
    });
    requestAnimationFrame(checkSections);
  });

  tabsEl.addEventListener('keydown', (e) => {
    if (!/Arrow(Left|Right)/.test(e.key)) return;
    const buttons = $$('#tabs button');
    const idx = buttons.indexOf(document.activeElement);
    if (idx < 0) return;
    const next = buttons[(idx + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length];
    next.focus();
    next.click();
  });
}

/* ==========================================================================
   Timeline rail
   ========================================================================== */
const railEl = $('#rail');
const moveRail = (dir) => {
  if (!railEl) return;
  railEl.scrollBy({ left: dir * Math.min(316, railEl.clientWidth * 0.8), behavior: reduced ? 'auto' : 'smooth' });
};
$('#prev')?.addEventListener('click', () => moveRail(-1));
$('#next')?.addEventListener('click', () => moveRail(1));
railEl?.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') { e.preventDefault(); moveRail(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); moveRail(-1); }
});

/* ==========================================================================
   Copy email
   ========================================================================== */
const copyBtn = $('#copy');
const addrEl = $('.addr');
if (copyBtn && addrEl) {
  copyBtn.addEventListener('click', async () => {
    try {
      if (!navigator.clipboard) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(addrEl.textContent.trim());
      copyBtn.textContent = 'Copied ✓';
    } catch (err) {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(addrEl);
      sel.removeAllRanges();
      sel.addRange(range);
      copyBtn.textContent = 'Selected — press Ctrl+C';
    }
    setTimeout(() => { copyBtn.textContent = 'Copy email'; }, 2200);
  });
}

/* ==========================================================================
   Pointer effects: tilt cards, card glow, magnetic buttons, cursor ring
   ========================================================================== */
function applyTilt(card, rot) {
  card.style.transform = `rotateX(${rot.rx}deg) rotateY(${rot.ry}deg)`;
}

if (finePointer && motionOn) {
  $$('.tilt').forEach((card) => {
    const rot = { rx: 0, ry: 0 };
    const apply = () => applyTilt(card, rot);
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      card.style.setProperty('--mx', px * 100 + '%');
      card.style.setProperty('--my', py * 100 + '%');
      spring(card, 'rx', (0.5 - py) * 5, { stiffness: 180, damping: 18 }, (v) => { rot.rx = v; apply(); });
      spring(card, 'ry', (px - 0.5) * 7, { stiffness: 180, damping: 18 }, (v) => { rot.ry = v; apply(); });
    });
    card.addEventListener('pointerleave', () => {
      spring(card, 'rx', 0, { stiffness: 140, damping: 16 }, (v) => { rot.rx = v; apply(); });
      spring(card, 'ry', 0, { stiffness: 140, damping: 16 }, (v) => { rot.ry = v; apply(); });
    });
  });

  $$('.card:not(.tilt)').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', e.clientX - r.left + 'px');
      card.style.setProperty('--my', e.clientY - r.top + 'px');
    });
  });

  $$('.mag').forEach((el) => {
    const pos = { x: 0, y: 0 };
    const apply = () => { el.style.transform = `translate(${pos.x}px,${pos.y}px)`; };
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const tx = (e.clientX - r.left - r.width / 2) * 0.25;
      const ty = (e.clientY - r.top - r.height / 2) * 0.35;
      spring(el, 'magx', tx, { stiffness: 260, damping: 16 }, (v) => { pos.x = v; apply(); });
      spring(el, 'magy', ty, { stiffness: 260, damping: 16 }, (v) => { pos.y = v; apply(); });
    });
    el.addEventListener('pointerleave', () => {
      spring(el, 'magx', 0, { stiffness: 200, damping: 12 }, (v) => { pos.x = v; apply(); });
      spring(el, 'magy', 0, { stiffness: 200, damping: 12 }, (v) => { pos.y = v; apply(); });
    });
  });
}

const ringEl = $('.ring');
if (ringEl && finePointer && motionOn) {
  let targetX = -100, targetY = -100, ringX = -100, ringY = -100;
  window.addEventListener('pointermove', (e) => { targetX = e.clientX; targetY = e.clientY; }, { passive: true });
  const ringLoop = () => {
    ringX += (targetX - ringX) * 0.2;
    ringY += (targetY - ringY) * 0.2;
    ringEl.style.transform = `translate(${ringX}px,${ringY}px)`;
    requestAnimationFrame(ringLoop);
  };
  requestAnimationFrame(ringLoop);
  document.addEventListener('pointerover', (e) => {
    const target = e.target;
    ringEl.classList.toggle('big', !!(target && target.closest && target.closest('a,button')));
  });
}

/* ==========================================================================
   Scroll progress
   ========================================================================== */
const progEl = $('#prog');
function updateProgress() {
  if (!progEl) return;
  const max = root.scrollHeight - innerHeight;
  const ratio = max > 0 ? clamp(scrollY / max, 0, 1) : 0;
  progEl.style.transform = `scaleX(${ratio})`;
}

/* ==========================================================================
   Lab progress bars (computed live from the course dates)
   ========================================================================== */
const LAB_TRACKS = [
  { start: '2026-08-17', end: '2027-01-29' },
  { start: '2026-12-01', end: '2027-07-31' }
];
function updateLabProgress() {
  $$('.window').forEach((win, idx) => {
    const track = LAB_TRACKS[idx];
    if (!track) return;
    const a = new Date(track.start + 'T00:00:00').getTime();
    const b = new Date(track.end + 'T00:00:00').getTime();
    const p = clamp((Date.now() - a) / (b - a), 0, 1);
    const fill = $('.fill', win);
    const now = $('.now', win);
    if (fill) fill.dataset.p = String(p);
    if (now) now.style.left = (p * 100).toFixed(1) + '%';
  });
}

function resetMotionBits() {
  $$('.fill').forEach((f) => { f.style.width = '0%'; });
  const arc = $('#arc');
  if (arc) {
    arc.style.removeProperty('stroke-dashoffset');
    arc.setAttribute('stroke-dashoffset', String(ARC_LEN));
  }
  if (termEl) {
    delete termEl.dataset.done;
    termEl.innerHTML = '';
  }
  $$('.km li').forEach((li) => li.classList.remove('done'));
}

/* ==========================================================================
   Replay (JV logo) + boot/scroll wiring + init
   ========================================================================== */
function resetForReplay() {
  if (booting) return;
  teamToken += 1;
  $$('#agents .agent, #agents .sel').forEach((el) => el.remove());
  sections.forEach((sec) => {
    (sec._team || []).forEach((a) => a.el.remove());
    sec._team = null;
    sec._done = false;
  });
  window.scrollTo({ top: 0, behavior: 'instant' });
  hideHero();
  $('#home')?.classList.remove('ready');
  pwrap?.classList.remove('color');
  resetMotionBits();
  setupLayers();
  placeBackdrop();
  updateProgress();
  requestAnimationFrame(() => startBoot());
}

$('#replay')?.addEventListener('click', (e) => {
  e.preventDefault();
  if (!motionOn) { window.scrollTo({ top: 0 }); return; }
  resetForReplay();
});

announceScrollCheck = checkSections;

let scrollTicking = false;
window.addEventListener('scroll', () => {
  if (scrollTicking) return;
  scrollTicking = true;
  requestAnimationFrame(() => {
    scrollTicking = false;
    updateProgress();
    checkSections();
  });
}, { passive: true });

let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { placeBackdrop(); checkSections(); updateProgress(); }, 120);
});

setInterval(sweepUnbuilt, 300);

function init() {
  window.__bootOK = 1;
  updateLabProgress();

  if (!motionOn) {
    bootEl.style.display = 'none';
    root.classList.remove('booting');
    const agentsLayer = $('#agents');
    if (agentsLayer) agentsLayer.style.display = 'none';
    setupLayers();
    $$('.fill').forEach((f) => { f.style.width = (+f.dataset.p * 100).toFixed(1) + '%'; });
    const arc = $('#arc');
    if (arc) { arc.style.removeProperty('stroke-dashoffset'); arc.setAttribute('stroke-dashoffset', String(ARC_FULL)); }
    $$('.km li').forEach((li) => li.classList.add('done'));
    if (termEl) { delete termEl.dataset.done; }
    $('#home')?.classList.add('ready');
    updateProgress();
    placeBackdrop();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeBackdrop);
    return;
  }

  window.scrollTo({ top: 0, behavior: 'instant' });
  setupLayers();
  resetMotionBits();
  hideHero();
  updateProgress();

  const begin = () => {
    placeBackdrop();
    requestAnimationFrame(() => startBoot());
  };
  const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
  const portrait = $('#portrait');
  const imageReady = portrait && portrait.decode ? portrait.decode().catch(() => {}) : Promise.resolve();
  Promise.race([
    Promise.all([fontsReady, imageReady]),
    new Promise((res) => setTimeout(res, 1500))
  ]).then(() => requestAnimationFrame(begin));
}

try {
  init();
} catch (err) {
  console.warn('[portfolio] init failed', err);
  root.classList.remove('booting');
  bootEl.style.display = 'none';
  $$('[data-in], .ln, #portrait, [data-in-bg]').forEach((el) => { el.style.opacity = '1'; });
  $$(LAYER_SELECTOR).forEach((el) => { el.style.opacity = '1'; });
}




