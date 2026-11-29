// Video player: renders either a real video file (when the backend returns a
// videoUrl) or a procedural canvas preview of the Hanging Orbit motion.

const THEMES = {
  concrete: { top: '#3a3a40', bot: '#141416', floor: '#232327', pillar: '#4a4a50', beam: '#8d8b86', beamDark: '#5d5b57', light: 'rgba(255,240,220,.10)', fx: 'dust' },
  sunset:   { top: '#F2994A', bot: '#3a1c2c', floor: '#2b1a1c', pillar: '#5b3a35', beam: '#a07a63', beamDark: '#6a4a3c', light: 'rgba(255,180,90,.22)', fx: 'dust' },
  neon:     { top: '#1a0b2e', bot: '#05040c', floor: '#0d0a1a', pillar: '#2b1a4a', beam: '#6a5a8a', beamDark: '#3a2f55', light: 'rgba(255,0,170,.16)', fx: 'neon' },
  forest:   { top: '#5d7a5a', bot: '#1a2418', floor: '#1d2a1a', pillar: '#2e3d28', beam: '#7d6f5a', beamDark: '#4f4535', light: 'rgba(220,255,210,.12)', fx: 'mist' },
  rain:     { top: '#3c4a58', bot: '#11161c', floor: '#1a2027', pillar: '#2e3944', beam: '#6f7b86', beamDark: '#46505a', light: 'rgba(200,220,255,.08)', fx: 'rain' },
  night:    { top: '#14203a', bot: '#05070d', floor: '#0c1018', pillar: '#1e2a40', beam: '#4e5a70', beamDark: '#2e3748', light: 'rgba(170,200,255,.10)', fx: 'stars' },
  snow:     { top: '#c9d3dc', bot: '#5c6872', floor: '#9aa6b0', pillar: '#7c8892', beam: '#a9b1b8', beamDark: '#7b848c', light: 'rgba(255,255,255,.18)', fx: 'snow' },
};

const fmt = (ms) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function createPlayer(els) {
  const { canvas, playBtn, muteBtn, scrubber, curTime, durTime, root } = els;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;

  let durationMs = 9000;
  let timeMs = 7000;            // reference UI shows 0:07
  let playing = false;
  let muted = true;
  let lastTs = null;
  let theme = THEMES.concrete;
  let faceImg = null;
  let outfit = '#F25C19';
  let hair = '#3B2416';
  let videoEl = null;
  let particles = makeParticles();
  let audio = null;

  // ---------- audio (ambient wind; real videos use their own track) ----------
  function ensureAudio() {
    if (audio) return audio;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ac = new AC();
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const filter = ac.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 700;
    const gain = ac.createGain(); gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(ac.destination);
    src.start();
    audio = { ac, gain, filter };
    return audio;
  }
  function syncAudio() {
    if (videoEl) { videoEl.muted = muted; return; }
    if (muted && !audio) return;
    const a = ensureAudio(); if (!a) return;
    if (a.ac.state === 'suspended') a.ac.resume();
    a.gain.gain.setTargetAtTime(playing && !muted ? 0.35 : 0, a.ac.currentTime, 0.15);
  }

  // ---------- controls ----------
  function setPlaying(p) {
    playing = p;
    root.classList.toggle('is-playing', p);
    playBtn.setAttribute('aria-label', p ? 'Pause' : 'Play');
    if (videoEl) p ? videoEl.play().catch(() => {}) : videoEl.pause();
    lastTs = null;
    syncAudio();
  }
  function setMuted(m) {
    muted = m;
    root.classList.toggle('is-muted', m);
    muteBtn.setAttribute('aria-label', m ? 'Unmute' : 'Mute');
    syncAudio();
  }
  function seek(ms) {
    timeMs = Math.max(0, Math.min(durationMs, ms));
    if (videoEl) videoEl.currentTime = timeMs / 1000;
    updateUI();
  }
  function updateUI() {
    scrubber.max = String(durationMs);
    scrubber.value = String(timeMs);
    scrubber.style.setProperty('--p', `${(timeMs / durationMs) * 100}%`);
    curTime.textContent = fmt(timeMs);
    durTime.textContent = fmt(durationMs);
  }

  playBtn.addEventListener('click', () => setPlaying(!playing));
  canvas.addEventListener('click', () => setPlaying(!playing));
  muteBtn.addEventListener('click', () => setMuted(!muted));
  scrubber.addEventListener('input', () => seek(Number(scrubber.value)));
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, [contenteditable], .modal:not([hidden])')) return;
    if (e.code === 'Space' || e.key === 'k') { e.preventDefault(); setPlaying(!playing); }
    else if (e.key === 'ArrowRight') seek(timeMs + 1000);
    else if (e.key === 'ArrowLeft') seek(timeMs - 1000);
    else if (e.key === 'm') setMuted(!muted);
  });

  // ---------- loading content ----------
  function load({ character, video }) {
    theme = THEMES[video?.theme] || THEMES.concrete;
    durationMs = video?.durationMs || 9000;
    timeMs = video ? 0 : 7000;
    particles = makeParticles();
    outfit = character?.colors?.top || outfit;
    hair = character?.colors?.hair || '#2a1d15';
    faceImg = null;
    if (character?.image) {
      const img = new Image();
      img.onload = () => {
        faceImg = img;
        if (!character.colors) { const c = sampleColors(img); outfit = c.outfit; hair = c.hair; }
      };
      img.src = character.image;
    }
    if (videoEl) { videoEl.pause(); videoEl = null; }
    if (video?.videoUrl) {
      videoEl = document.createElement('video');
      videoEl.src = video.videoUrl; videoEl.loop = true; videoEl.playsInline = true; videoEl.muted = muted;
      videoEl.crossOrigin = 'anonymous';
      videoEl.addEventListener('loadedmetadata', () => { durationMs = videoEl.duration * 1000; updateUI(); });
    }
    updateUI();
  }

  // ---------- render loop ----------
  function frame(ts) {
    if (playing && !videoEl) {
      if (lastTs != null) timeMs = (timeMs + (ts - lastTs)) % durationMs;
      lastTs = ts;
      updateUI();
    } else if (videoEl && playing) {
      timeMs = videoEl.currentTime * 1000;
      updateUI();
    }
    if (videoEl && videoEl.readyState >= 2) drawVideo();
    else draw(timeMs / 1000);
    requestAnimationFrame(frame);
  }

  function drawVideo() {
    const vw = videoEl.videoWidth, vh = videoEl.videoHeight;
    const s = Math.max(W / vw, H / vh);
    ctx.drawImage(videoEl, (W - vw * s) / 2, (H - vh * s) / 2, vw * s, vh * s);
  }

  function draw(t) {
    const orbit = (t / (durationMs / 1000)) * Math.PI * 2;
    const c = Math.cos(orbit), s = Math.sin(orbit);
    const cx = W / 2;

    // sky / backdrop
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, theme.top); g.addColorStop(1, theme.bot);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    if (theme.fx === 'stars') drawStars(orbit);

    // background pillars on a far ring (parallax with orbit)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - orbit;
      const z = Math.cos(a);
      if (z < 0) continue;
      const x = cx + Math.sin(a) * W * 1.1;
      const w = 30 + 60 * z;
      ctx.fillStyle = shade(theme.pillar, -0.35 + z * 0.35);
      ctx.globalAlpha = 0.35 + z * 0.5;
      ctx.fillRect(x - w / 2, 0, w, H * 0.82);
      if (theme.fx === 'neon') {
        ctx.fillStyle = i % 2 ? '#ff2bd6' : '#22e4ff';
        ctx.globalAlpha = 0.25 + 0.5 * z;
        ctx.fillRect(x - 2, H * 0.15, 4, H * 0.5);
      }
    }
    ctx.globalAlpha = 1;

    // floor
    const fy = H * 0.8;
    const fg = ctx.createLinearGradient(0, fy, 0, H);
    fg.addColorStop(0, shade(theme.floor, 0.1)); fg.addColorStop(1, shade(theme.floor, -0.4));
    ctx.fillStyle = fg; ctx.fillRect(0, fy, W, H - fy);

    // light cone
    const lg = ctx.createRadialGradient(cx, 120, 10, cx, 420, 520);
    lg.addColorStop(0, theme.light); lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H);

    // character + beam
    const beamY = 150;
    const sway = Math.sin(t * Math.PI * 2 / 2.6) * 0.07;
    // shadow on floor
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.ellipse(cx + Math.sin(sway) * 220, fy + 40, 70 + 20 * Math.abs(c), 14, 0, 0, Math.PI * 2); ctx.fill();

    drawBeam(cx, beamY, c, s);
    drawFigure(cx, beamY + 14, c, s, sway, t);

    // atmospheric fx
    drawParticles(t, orbit);

    // vignette
    const v = ctx.createRadialGradient(cx, H / 2, H * 0.25, cx, H / 2, H * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.55)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  }

  function drawBeam(cx, y, c, s) {
    // beam runs along world X; camera orbit changes its projected direction
    const L = 900;
    const ends = [1, -1].map((dir) => {
      const lateral = dir * c * L;
      const depth = dir * s;                 // -1 near, +1 far
      const scale = 1 - depth * 0.45;
      return { x: cx + lateral, y: y - depth * 70, th: 34 * scale };
    });
    const [a, b] = ends;
    ctx.fillStyle = theme.beam;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y - a.th / 2); ctx.lineTo(b.x, b.y - b.th / 2);
    ctx.lineTo(b.x, b.y + b.th / 2); ctx.lineTo(a.x, a.y + a.th / 2); ctx.closePath(); ctx.fill();
    // underside
    ctx.fillStyle = theme.beamDark;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y + a.th / 2); ctx.lineTo(b.x, b.y + b.th / 2);
    ctx.lineTo(b.x, b.y + b.th / 2 + 10 * (1 - Math.abs(c)) + 4); ctx.lineTo(a.x, a.y + a.th / 2 + 10 * (1 - Math.abs(c)) + 4);
    ctx.closePath(); ctx.fill();
    // when seen end-on, show beam cross-section
    if (Math.abs(c) < 0.35) {
      const near = s < 0 ? a : b;
      ctx.fillStyle = shade(theme.beam, -0.15);
      const w = 60 * (1 - Math.abs(c) / 0.35) + 20;
      ctx.fillRect(near.x - w / 2, near.y - near.th / 2, w, near.th + 6);
    }
  }

  function drawFigure(hx, hy, c, s, sway, t) {
    const k = 1.35; // figure scale
    const wf = 0.5 + 0.5 * Math.abs(c); // width foreshortening
    const front = c; // >0 facing camera
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(sway);
    ctx.scale(k, k);
    ctx.lineCap = 'round';

    const torsoX = 24 * c;          // torso shifts relative to the raised arm
    const shoulderY = 92;
    const freeShoulderX = torsoX + 24 * c;
    const skin = '#d9a988';
    const pants = '#22232a';

    const drawFreeArm = () => {
      const swing = Math.sin(t * Math.PI * 2 / 2.6 + 0.6) * 6;
      line(freeShoulderX, shoulderY + 6, freeShoulderX + 6 * c + swing * 0.3, shoulderY + 58, 13, outfit);
      line(freeShoulderX + 6 * c + swing * 0.3, shoulderY + 58, freeShoulderX + 4 * c + swing, shoulderY + 108, 11, skin);
    };
    const drawLegs = () => {
      const kick = Math.sin(t * Math.PI * 2 / 2.6 + 1.2) * 5;
      [-1, 1].forEach((side) => {
        const lx = torsoX + side * 11 * wf;
        line(lx, 210, lx + side * 2 + kick * 0.4 * side, 290, 18, pants);
        line(lx + side * 2 + kick * 0.4 * side, 290, lx + kick * side * 0.2 + 3 * c, 360, 15, pants);
        ctx.fillStyle = '#111';
        ctx.beginPath(); ctx.ellipse(lx + kick * side * 0.2 + 3 * c + 6 * c, 366, 8 + 6 * Math.abs(c), 6, 0, 0, Math.PI * 2); ctx.fill();
      });
    };

    if (s > 0) drawFreeArm();            // free arm behind body
    // raised (hanging) arm: hand on beam -> shoulder directly below
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.ellipse(0, 0, 9, 7, 0, 0, Math.PI * 2); ctx.fill();   // hand
    line(0, 4, 0, 52, 11, skin);
    line(0, 50, 0, shoulderY + 4, 13, outfit);

    drawLegs();

    // torso
    ctx.fillStyle = outfit;
    roundRect(torsoX - 33 * wf, shoulderY - 4, 66 * wf, 122, 18 * wf + 6);
    ctx.fillStyle = 'rgba(0,0,0,.18)';
    roundRect(torsoX + (c > 0 ? 8 : -33) * wf, shoulderY - 4, 25 * wf, 122, 12);

    // head
    const headX = torsoX * 0.55;
    const headY = 62;
    const r = 25;
    line(headX, headY + 20, torsoX * 0.6, shoulderY, 12, skin); // neck
    ctx.save();
    ctx.beginPath(); ctx.ellipse(headX, headY, r * (0.85 + 0.15 * wf), r * 1.12, 0, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = hair; ctx.fillRect(headX - r * 2, headY - r * 2, r * 4, r * 4);
    if (faceImg && front > -0.15) {
      ctx.globalAlpha = Math.min(1, (front + 0.15) / 0.5);
      const sw = faceImg.width * 0.62, sh = sw * 1.15;
      const sx = faceImg.width * 0.5 - sw / 2 - c * 0 , sy = faceImg.height * 0.42 - sh / 2;
      const dw = r * 2.4 * (0.6 + 0.4 * wf);
      ctx.drawImage(faceImg, sx, Math.max(0, sy), sw, sh, headX - dw / 2 + (1 - Math.abs(c)) * 10 * Math.sign(s || 1), headY - r * 1.3, dw, r * 2.7);
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    if (s <= 0) drawFreeArm();           // free arm in front
    ctx.restore();
  }

  function line(x1, y1, x2, y2, w, color) {
    ctx.strokeStyle = color; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.min(r, w / 2));
    else ctx.rect(x, y, w, h);
    ctx.fill();
  }

  function makeParticles() {
    return Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), v: 0.3 + Math.random() }));
  }
  function drawParticles(t, orbit) {
    const fx = theme.fx;
    if (fx === 'stars') return;
    ctx.save();
    particles.forEach((p) => {
      const px = ((p.x - orbit / (Math.PI * 2) * (0.4 + p.z)) % 1 + 1) % 1 * W;
      if (fx === 'rain') {
        const py = ((p.y + t * p.v * 1.6) % 1) * H;
        ctx.strokeStyle = 'rgba(200,220,255,.35)'; ctx.lineWidth = 1 + p.z;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - 4, py + 24 + p.z * 20); ctx.stroke();
      } else if (fx === 'snow') {
        const py = ((p.y + t * p.v * 0.08) % 1) * H;
        ctx.fillStyle = 'rgba(255,255,255,.8)';
        ctx.beginPath(); ctx.arc(px + Math.sin(t + p.x * 10) * 8, py, 1.5 + p.z * 2.5, 0, Math.PI * 2); ctx.fill();
      } else if (fx === 'mist') {
        ctx.fillStyle = 'rgba(220,235,220,.025)';
        ctx.beginPath(); ctx.arc(px, H * (0.55 + p.y * 0.4), 60 + p.z * 80, 0, Math.PI * 2); ctx.fill();
      } else {
        const py = ((p.y - t * p.v * 0.01) % 1 + 1) % 1 * H;
        ctx.fillStyle = fx === 'neon' ? `rgba(255,${80 + p.z * 150},230,.5)` : 'rgba(255,240,220,.35)';
        ctx.beginPath(); ctx.arc(px, py, 0.8 + p.z * 1.4, 0, Math.PI * 2); ctx.fill();
      }
    });
    ctx.restore();
  }
  function drawStars(orbit) {
    particles.forEach((p) => {
      const px = ((p.x - orbit / (Math.PI * 2) * 0.3) % 1 + 1) % 1 * W;
      ctx.fillStyle = `rgba(255,255,255,${0.3 + p.z * 0.6})`;
      ctx.fillRect(px, p.y * H * 0.6, 1.5, 1.5);
    });
  }

  requestAnimationFrame(frame);
  setMuted(true);
  updateUI();

  return {
    load,
    pause: () => setPlaying(false),
    play: () => setPlaying(true),
    /** Capture current frame as a small thumbnail data URL. */
    thumbnail(atMs = 2200) {
      const prev = timeMs; draw(atMs / 1000);
      const off = document.createElement('canvas'); off.width = 135; off.height = 240;
      off.getContext('2d').drawImage(canvas, 0, 0, off.width, off.height);
      draw(prev / 1000);
      return off.toDataURL('image/jpeg', 0.7);
    },
  };
}

// ---------- helpers ----------
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = (v) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

function sampleColors(img) {
  const c = document.createElement('canvas'); c.width = 24; c.height = 32;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, 24, 32);
  const avg = (y0, y1) => {
    const d = x.getImageData(4, y0, 16, y1 - y0).data; let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    return `rgb(${(r / n) | 0},${(g / n) | 0},${(b / n) | 0})`;
  };
  try { return { outfit: avg(24, 32), hair: avg(0, 4) }; } catch { return { outfit: '#F25C19', hair: '#2a1d15' }; }
}
