/* Living ASCII — a local, dependency-free portrait renderer. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const canvas = $('portrait'), ctx = canvas.getContext('2d', { alpha: false });
  const stage = $('stage');
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
  const random = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const ramp = ' .,:;i!+*?%S#@';
  const palettes = { ivory: [223, 215, 195], lime: [208, 238, 139], amber: [233, 180, 120], lavender: [182, 166, 226], ice: [156, 210, 223] };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const state = { mode: 'organic', speed: 1, detail: 100, palette: 'ivory', glow: true, pointer: true, playing: !reduced.matches };
  let width = 0, height = 0, dpr = 1, source = null, cells = [], grid = [], cols = 0, rows = 0;
  let bounds = { x: 0, y: 0, w: 1, h: 1 }, cellH = 7, cellW = 4.2;
  let time = 0, reveal = 0, previous = 0, dirty = true, request = 0, frameCount = 0, fpsStart = 0;
  let eyePoints = [], calibration = null, savedPlaying = true, loadSequence = 0;
  let toastTimer, resizeTimer;
  let video = null, videoUrl = null, lastVideoTime = -1, lastSampleTime = 0;
  const sampleCanvas = document.createElement('canvas');
  const sampleContext = sampleCanvas.getContext('2d', { willReadFrequently: true });
  const pointer = { x: .5, y: .5, sx: .5, sy: .5, active: false, presence: 0 };
  const ripples = [];
  const modeMix = { organic: 1, wave: 0, orbit: 0 };
  const bloom = document.createElement('canvas'), bloomCtx = bloom.getContext('2d');
  const dust = Array.from({ length: 65 }, (_, i) => ({ x: random(i), y: random(i + 90), z: random(i + 180) }));
  const toast = (message) => { $('toast').textContent = message; $('toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 4200); };

  function build() {
    const rect = stage.getBoundingClientRect();
    width = Math.round(rect.width); height = Math.round(rect.height);
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bloom.width = Math.ceil(width / 3); bloom.height = Math.ceil(height / 3);
    if (!source || !width || !height) { dirty = true; return; }
    const aspect = video ? video.videoWidth / video.videoHeight : source.width / source.height;
    const h = Math.min(height * .92, width * .83 / aspect), w = h * aspect;
    bounds = { x: (width - w) / 2, y: (height - h) / 2 - 6, w, h };
    // Bound both dimensions: panoramic input must not create unbounded glyph counts.
    rows = Math.min(state.detail, Math.max(12, Math.round(state.detail * 2.4 / (aspect / .6))));
    cols = Math.max(2, Math.min(360, Math.round(rows * aspect / .6)));
    cellH = h / rows; cellW = w / cols;
    sampleCanvas.width = cols; sampleCanvas.height = rows;
    sampleFrame();
  }

  function sampleFrame() {
    if (!source || !cols || (video && video.readyState < 2)) return;
    sampleContext.clearRect(0, 0, cols, rows);
    sampleContext.drawImage(source, 0, 0, cols, rows);
    const data = sampleContext.getImageData(0, 0, cols, rows).data;
    const lum = new Float32Array(cols * rows), background = new Uint8Array(cols * rows);
    for (let i = 0; i < lum.length; i++) lum[i] = (.2126 * data[i * 4] + .7152 * data[i * 4 + 1] + .0722 * data[i * 4 + 2]) / 255;
    // Remove only bright, neutral pixels connected to the border; retain facial highlights.
    const queue = [];
    function visit(i) {
      if (background[i]) return;
      const p = i * 4;
      if (data[p + 3] < 30 || (lum[i] > .87 && Math.max(data[p], data[p + 1], data[p + 2]) - Math.min(data[p], data[p + 1], data[p + 2]) < 24)) { background[i] = 1; queue.push(i); }
    }
    if (!video) {
      for (let x = 0; x < cols; x++) { visit(x); visit((rows - 1) * cols + x); }
      for (let y = 0; y < rows; y++) { visit(y * cols); visit(y * cols + cols - 1); }
    }
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q], x = i % cols;
      if (x > 0) visit(i - 1); if (x < cols - 1) visit(i + 1);
      if (i >= cols) visit(i - cols); if (i < cols * (rows - 1)) visit(i + cols);
    }
    cells = []; grid = new Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c, p = i * 4;
      if (background[i] || data[p + 3] < 30 || lum[i] < .026) continue;
      const mean = (lum[i] + lum[r * cols + Math.max(0, c - 1)] + lum[r * cols + Math.min(cols - 1, c + 1)] + lum[Math.max(0, r - 1) * cols + c] + lum[Math.min(rows - 1, r + 1) * cols + c]) / 5;
      const light = clamp(Math.pow(lum[i], .78) + (lum[i] - mean) * 1.8);
      const u = c / cols, v = r / rows, seed = random(i);
      const cell = { c, r, u, v, light, seed, char: ramp[Math.max(1, Math.round(light * (ramp.length - 1)))], alpha: smooth(Math.min(c, cols - 1 - c, r, rows - 1 - r) / 4) * clamp(light * 2.8, .12, 1) * data[p + 3] / 255, rgb: [data[p], data[p + 1], data[p + 2]], delay: Math.hypot((u - .5) * .8, v - .37) * 1.3 + seed * .3 };
      for (const eye of eyePoints) {
        const dx = (u - eye.x) / eye.w, dy = (v - eye.y) / eye.h;
        if (dx * dx + dy * dy < 1) cell.eye = { dx, dy };
      }
      cells.push(cell); grid[i] = cell;
    }
    recolor(); $('character-count').textContent = cells.length.toLocaleString(); dirty = true;
    if (video) lastVideoTime = video.currentTime;
  }

  function recolor() {
    for (const cell of cells) {
      const color = palettes[state.palette] || cell.rgb;
      const factor = state.palette === 'original' ? 1.2 : .55 + cell.light * .55;
      cell.color = `rgb(${color.map(v => Math.round(Math.min(255, v * factor))).join(',')})`;
    }
    dirty = true;
  }

  function draw(dt) {
    const motion = reduced.matches || calibration ? 0 : 1;
    const t = time;
    const blend = 1 - Math.exp(-dt * 7);
    for (const mode of Object.keys(modeMix)) modeMix[mode] += ((state.mode === mode ? 1 : 0) - modeMix[mode]) * (state.playing ? blend : 1);
    pointer.sx += (pointer.x - pointer.sx) * blend; pointer.sy += (pointer.y - pointer.sy) * blend;
    pointer.presence += ((pointer.active && state.pointer ? 1 : 0) - pointer.presence) * blend;
    ctx.globalAlpha = 1; ctx.fillStyle = '#0b0e0b'; ctx.fillRect(0, 0, width, height);
    const ambient = ctx.createRadialGradient(width * .5, height * .38, 0, width * .5, height * .4, height * .75);
    ambient.addColorStop(0, '#1a2016'); ambient.addColorStop(1, '#0b0e0b'); ctx.fillStyle = ambient; ctx.fillRect(0, 0, width, height);
    // Sparse ambient type and dust give the portrait depth without competing with it.
    ctx.font = '9px monospace'; ctx.fillStyle = '#8d9e71'; ctx.textBaseline = 'middle';
    for (let i = 0; i < dust.length; i++) {
      const d = dust[i], x = ((d.x + t * .002 * d.z * motion) % 1) * width;
      const y = ((d.y - t * .003 * motion + 100) % 1) * height;
      ctx.globalAlpha = .055 + d.z * .12;
      if (i % 3 === 0) ctx.fillText('·:+'.charAt(i % 5 % 3), x, y); else ctx.fillRect(x, y, 1, 1);
    }
    if (!source) { ctx.globalAlpha = 1; ctx.fillStyle = '#a5b88d'; ctx.textAlign = 'center'; ctx.fillText('Choose a portrait to begin', width / 2, height / 2); ctx.textAlign = 'left'; return; }
    if (calibration) {
      ctx.globalAlpha = .85; ctx.drawImage(source, bounds.x, bounds.y, bounds.w, bounds.h); ctx.globalAlpha = 1;
      for (const pt of calibration) { ctx.strokeStyle = '#d4ef9b'; ctx.beginPath(); ctx.arc(bounds.x + pt.x * bounds.w, bounds.y + pt.y * bounds.h, 6, 0, Math.PI * 2); ctx.stroke(); }
      return;
    }
    const intro = reduced.matches ? 1 : smooth(reveal / 3.2);
    const zoom = 1 + (1 - intro) * .09;
    ctx.save(); ctx.translate(width / 2, height * .4); ctx.scale(zoom, zoom); ctx.translate(-width / 2, -height * .4);
    ctx.font = `${Math.max(4, cellH * .96)}px 'Courier New', monospace`;
    const mx = pointer.sx * width, my = pointer.sy * height, breathe = Math.sin(t * 1.2) * motion * (video ? 0 : 1);
    const blinkCycle = t % 5.7;
    const blink = motion && blinkCycle > 4.8 && blinkCycle < 5.04 ? Math.sin((blinkCycle - 4.8) / .24 * Math.PI) : 0;
    for (let i = ripples.length - 1; i >= 0; i--) if (t - ripples[i].time > 2.4) ripples.splice(i, 1);
    for (const cell of cells) {
      const progress = reduced.matches ? 1 : clamp((reveal - cell.delay) / 1.5);
      if (progress <= 0) continue;
      const eased = 1 - Math.pow(1 - progress, 4);
      let x = bounds.x + cell.u * bounds.w, y = bounds.y + cell.v * bounds.h;
      let alpha = cell.alpha * smooth(progress * 2), char = cell.char, color = cell.color;
      // Deterministic particles coalesce along curved paths, never popping to new positions.
      const scatter = (1 - eased) * motion;
      x += Math.cos(cell.seed * 30 + progress * 3) * scatter * width * .47;
      y += Math.sin(cell.seed * 21 + progress * 2) * scatter * height * .4;
      if (progress < .7) char = ramp[1 + (Math.floor(reveal * 16 + cell.seed * 80) % (ramp.length - 1))];
      const lower = smooth((cell.v - .48) / .5);
      x += Math.sin(t * .6) * 1.8 * motion * (video ? 0 : 1) + (cell.u - .5) * breathe * lower * 2.2;
      y -= breathe * (1 + lower * 2);
      if (modeMix.organic > .001 && !video) {
        const hair = clamp((Math.abs(cell.u - .5) - .15) * 6) * (1 - smooth((cell.v - .68) / .2));
        x += Math.sin(t * 1.5 + cell.v * 9 + cell.u * 5) * hair * 5 * motion * modeMix.organic;
        y += Math.sin(t * .9 + cell.u * 8) * hair * 2 * motion * modeMix.organic;
      }
      if (modeMix.wave > .001) {
        x += Math.sin(cell.v * 13 - t * 2.2) * 9 * motion * modeMix.wave;
        y += Math.cos(cell.u * 11 + t * 1.6) * 3 * motion * modeMix.wave;
        alpha *= 1 - (.15 - .15 * Math.sin(cell.v * 15 - t * 2)) * modeMix.wave;
      }
      if (modeMix.orbit > .001) {
        const depth = (cell.light - .4) * 26;
        x += Math.sin(t * .7) * depth * motion * modeMix.orbit;
        y += Math.cos(t * .7) * depth * .25 * motion * modeMix.orbit;
        x += Math.cos(t * .9 + cell.v * 8) * 2 * motion * modeMix.orbit;
      }
      if (cell.eye) {
        const gx = Math.round((pointer.sx - .5) * 3 * pointer.presence * motion);
        const gy = Math.round((pointer.sy - .5) * 2 * pointer.presence * motion);
        const sampled = grid[(cell.r - gy) * cols + cell.c - gx];
        if (sampled?.eye) { char = sampled.char; color = sampled.color; }
        if (blink > .1 && cell.eye.dy < -1 + blink * 2) { char = cell.eye.dy > -1 + blink * 2 - .4 ? '−' : '+'; }
      }
      if (state.pointer && pointer.presence > .01 && motion) {
        const dx = x - mx, dy = y - my, distance = Math.hypot(dx, dy), radius = Math.min(width, height) * .23;
        if (distance < radius) {
          const force = Math.pow(1 - distance / radius, 2) * pointer.presence;
          x += dx / (distance || 1) * force * 15; y += dy / (distance || 1) * force * 15;
          alpha = Math.min(1, alpha + force * .35);
        }
      }
      for (const ripple of ripples) {
        const age = t - ripple.time, dx = x - ripple.x, dy = y - ripple.y, dist = Math.hypot(dx, dy);
        const envelope = Math.exp(-Math.pow((dist - age * 210) / 28, 2)) * (1 - age / 2.4) * motion;
        x += dx / (dist || 1) * envelope * 15; y += dy / (dist || 1) * envelope * 15;
        alpha = clamp(alpha + envelope * .5);
      }
      ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.fillText(char, x, y);
    }
    ctx.restore(); ctx.globalAlpha = 1;
    if (state.glow) {
      bloomCtx.clearRect(0, 0, bloom.width, bloom.height); bloomCtx.drawImage(canvas, 0, 0, bloom.width, bloom.height);
      ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = .24; ctx.filter = 'blur(5px)'; ctx.drawImage(bloom, 0, 0, width, height); ctx.restore();
    }
  }

  function loop(now) {
    request = 0;
    const dt = Math.min((now - (previous || now)) / 1000, .05); previous = now;
    if (state.playing && !calibration) { time += dt * state.speed; reveal += dt; }
    if (video && !video.seeking && video.currentTime !== lastVideoTime && now - lastSampleTime >= 1000 / 30) {
      sampleFrame(); lastSampleTime = now; updateTimeline();
    }
    if (state.playing || dirty) { draw(dt); dirty = false; frameCount++; }
    if (now - fpsStart > 1000) { $('fps').textContent = state.playing ? Math.round(frameCount * 1000 / (now - fpsStart)) : '—'; frameCount = 0; fpsStart = now; }
    if (!document.hidden) request = requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(request); request = 0; video?.pause(); }
    else if (!request) { previous = 0; fpsStart = performance.now(); frameCount = 0; request = requestAnimationFrame(loop); syncVideoPlayback(); }
  });

  function releaseVideo() {
    if (video) { video.pause(); video.removeAttribute('src'); video.load(); video.remove(); }
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    video = null; videoUrl = null; lastVideoTime = -1;
    $('video-controls').hidden = true; $('calibrate').hidden = false;
    $('replay').setAttribute('aria-label', 'Replay reveal');
  }
  function syncVideoPlayback() {
    if (!video) return;
    const current = video;
    if (state.playing && !document.hidden) {
      current.play().catch(error => {
        if (video !== current || error.name === 'AbortError' || !state.playing) return;
        state.playing = false; updatePlay(); toast('Playback paused. Press Play to start the video.');
      });
    } else current.pause();
  }
  function formatTime(value) {
    if (!Number.isFinite(value)) return '0:00';
    return `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`;
  }
  function updateTimeline() {
    if (!video) return;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    $('seek').disabled = !duration;
    $('seek').max = duration || 1; $('seek').value = video.currentTime;
    $('seek').setAttribute('aria-valuetext', `${formatTime(video.currentTime)} of ${formatTime(duration)}`);
    rangeStyle($('seek'));
    $('video-time').textContent = `${formatTime(video.currentTime)} / ${formatTime(duration)}`;
  }

  function updatePlay() {
    $('play').textContent = state.playing ? 'Ⅱ' : '▷';
    $('play').setAttribute('aria-label', state.playing ? 'Pause animation' : 'Play animation');
    $('play').title = `${state.playing ? 'Pause' : 'Play'} (Space)`;
    $('live-label').textContent = state.playing ? 'LIVE PREVIEW' : 'PAUSED';
    if (!state.playing) $('fps').textContent = '—';
    syncVideoPlayback();
    dirty = true;
  }
  function replay() { cancelCalibration(); reveal = video || reduced.matches ? 10 : 0; if (video) video.currentTime = 0; ripples.length = 0; state.playing = !reduced.matches; updatePlay(); }
  async function loadImage(src, name, sample = false) {
    const seq = ++loadSequence;
    try {
      const img = new Image(); img.src = src; await img.decode();
      if (seq !== loadSequence) return;
      if (img.width * img.height > 60_000_000) throw new Error('This image is too large. Try one under 60 megapixels.');
      cancelCalibration();
      releaseVideo();
      // Keep a bounded decoded source so giant photos do not slow down density changes.
      const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
      const normalized = document.createElement('canvas'); normalized.width = Math.max(1, Math.round(img.width * scale)); normalized.height = Math.max(1, Math.round(img.height * scale));
      normalized.getContext('2d').drawImage(img, 0, 0, normalized.width, normalized.height); source = normalized;
      eyePoints = sample ? [{ x: .346, y: .374, w: .025, h: .015 }, { x: .461, y: .395, w: .034, h: .016 }] : [];
      $('source-name').replaceChildren();
      const dot = document.createElement('i'); $('source-name').append(dot, document.createTextNode(name));
      if (sample) { const small = document.createElement('small'); small.textContent = ' · sample portrait'; $('source-name').append(small); }
      $('canvas-label').textContent = sample ? '01 / THE MUSE' : '02 / YOUR PORTRAIT';
      build(); replay();
      if (!sample) toast('Your portrait is ready. Set eye tracking to bring it to life.');
    } catch (error) { if (seq === loadSequence) toast(error.message.includes('megapixels') ? error.message : 'Could not open this image. Try a JPG, PNG, or WebP.'); }
    finally { if (src.startsWith('blob:')) URL.revokeObjectURL(src); }
  }
  async function loadVideo(file) {
    const seq = ++loadSequence, url = URL.createObjectURL(file), candidate = document.createElement('video');
    candidate.muted = true; candidate.loop = true; candidate.playsInline = true; candidate.preload = 'auto';
    let adopted = false;
    toast('Opening video locally…');
    try {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => finish(new Error('timeout')), 15000);
        const finish = error => { clearTimeout(timeout); candidate.onloadeddata = null; candidate.onseeked = null; candidate.onerror = null; error ? reject(error) : resolve(); };
        candidate.onloadeddata = () => {
          // Some locally recorded WebM files omit duration metadata. Probe the end
          // once, then return to the first frame before adopting the video.
          if (candidate.duration === Infinity) {
            candidate.onseeked = () => { candidate.onseeked = () => finish(); candidate.currentTime = 0; };
            candidate.currentTime = 1e10;
          } else finish();
        };
        candidate.onerror = () => finish(new Error('decode'));
        candidate.src = url; candidate.load();
      });
      if (seq !== loadSequence) return;
      if (!candidate.videoWidth || !candidate.videoHeight) throw new Error('dimensions');
      cancelCalibration(); releaseVideo();
      video = candidate; videoUrl = url; source = video; adopted = true;
      video.id = 'video-source'; video.hidden = true; document.body.append(video);
      eyePoints = []; reveal = 10; ripples.length = 0;
      $('source-name').textContent = file.name; $('canvas-label').textContent = '03 / YOUR VIDEO';
      $('video-controls').hidden = false; $('calibrate').hidden = true;
      $('replay').setAttribute('aria-label', 'Restart video');
      $('mute').textContent = 'Unmute'; $('mute').setAttribute('aria-pressed', 'false');
      $('video-loop').checked = true; $('video-rate').value = '1';
      video.addEventListener('seeked', () => { if (video === candidate) { sampleFrame(); updateTimeline(); } });
      video.addEventListener('durationchange', () => { if (video === candidate) updateTimeline(); });
      video.addEventListener('ended', () => { if (video === candidate) { state.playing = false; updatePlay(); updateTimeline(); } });
      video.addEventListener('error', () => { if (video === candidate) { state.playing = false; updatePlay(); toast('Video playback failed. Try an MP4 (H.264) or WebM video.'); } });
      build(); updateTimeline(); state.playing = !reduced.matches; updatePlay();
      toast('Video ready. Change the palette or scrub to any frame.');
    } catch { if (seq === loadSequence) toast('Could not open this video. Try an MP4 (H.264) or WebM video.'); }
    finally { if (!adopted) { candidate.pause(); candidate.removeAttribute('src'); candidate.load(); URL.revokeObjectURL(url); } }
  }
  function loadFile(file) {
    if (!file) return;
    if (file.type.startsWith('video/') || (!file.type && /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name))) {
      if (file.size > 100 * 1024 * 1024) return toast('Please choose a video smaller than 100 MB.');
      loadVideo(file); return;
    }
    if (!file.type.startsWith('image/')) { toast('Please choose an image or video file.'); return; }
    if (file.size > 20 * 1024 * 1024) { toast('Please choose an image smaller than 20 MB.'); return; }
    loadImage(URL.createObjectURL(file), file.name);
  }
  $('upload').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', () => { loadFile($('file').files[0]); $('file').value = ''; });
  $('reset-photo').addEventListener('click', () => loadImage(window.SAMPLE_PORTRAIT || 'assets/muse.jpg', 'The muse', true));
  $('seek').addEventListener('input', e => { if (video) video.currentTime = Number(e.target.value); });
  $('video-rate').addEventListener('change', e => { if (video) video.playbackRate = Number(e.target.value); });
  $('video-loop').addEventListener('change', e => { if (video) video.loop = e.target.checked; });
  $('mute').addEventListener('click', () => {
    if (!video) return;
    video.muted = !video.muted; $('mute').textContent = video.muted ? 'Unmute' : 'Mute';
    $('mute').setAttribute('aria-pressed', String(!video.muted));
  });
  let dragDepth = 0;
  window.addEventListener('dragenter', e => { e.preventDefault(); if (Array.from(e.dataTransfer.types).includes('Files')) { dragDepth++; document.body.classList.add('dragging'); } });
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('dragleave', e => { e.preventDefault(); if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
  window.addEventListener('drop', e => { e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging'); loadFile(e.dataTransfer.files[0]); });
  window.addEventListener('dragend', () => { dragDepth = 0; document.body.classList.remove('dragging'); });

  function cancelCalibration() {
    if (!calibration) return;
    calibration = null; $('calibration').hidden = true; state.playing = savedPlaying; updatePlay();
  }
  $('calibrate').addEventListener('click', () => {
    if (video) return toast('Eye calibration is for photos. Video uses the original movement.');
    if (!source) return toast('Choose a portrait first.');
    if (calibration) return;
    savedPlaying = state.playing; state.playing = false; calibration = []; reveal = 10;
    $('calibration').hidden = false; $('calibration-text').textContent = '1 / 3 · Click the left eye'; updatePlay();
  });
  $('cancel-calibration').addEventListener('click', cancelCalibration);
  function position(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  canvas.addEventListener('pointermove', e => {
    const p = position(e); pointer.x = p.x / width; pointer.y = p.y / height; pointer.active = true;
    $('coordinates').textContent = `X ${pointer.x.toFixed(3)}   Y ${pointer.y.toFixed(3)}`;
  });
  canvas.addEventListener('pointerleave', () => { pointer.active = false; });
  canvas.addEventListener('pointerdown', e => {
    const p = position(e);
    if (calibration) {
      const x = (p.x - bounds.x) / bounds.w, y = (p.y - bounds.y) / bounds.h;
      if (x < 0 || x > 1 || y < 0 || y > 1) return toast('Click a point inside the photograph.');
      calibration.push({ x, y }); dirty = true;
      if (calibration.length < 3) { $('calibration-text').textContent = calibration.length === 1 ? '2 / 3 · Click the right eye' : '3 / 3 · Click the bottom of the chin'; return; }
      const [left, right, chin] = calibration, dist = Math.abs(right.x - left.x);
      if (dist < .035 || chin.y <= Math.max(left.y, right.y)) { calibration = []; $('calibration-text').textContent = '1 / 3 · Click the left eye'; return toast('Try again: select both eyes, then a point below them on the chin.'); }
      eyePoints = [left, right].map(p => ({ ...p, w: dist * .25, h: dist * .12 * source.width / source.height }));
      cancelCalibration(); build(); toast('Eye tracking is on. A little more human.'); return;
    }
    if (state.pointer && !reduced.matches) { ripples.push({ ...p, time }); if (ripples.length > 5) ripples.shift(); dirty = true; }
  });
  $('play').addEventListener('click', () => { if (calibration) cancelCalibration(); state.playing = !state.playing; updatePlay(); });
  $('replay').addEventListener('click', replay);
  document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => {
    state.mode = button.dataset.mode;
    document.querySelectorAll('[data-mode]').forEach(b => { const active = b === button; b.classList.toggle('active', active); b.setAttribute('aria-pressed', active); });
    $('mode-label').textContent = { organic: 'Organic flow', wave: 'Liquid wave', orbit: 'Depth orbit' }[state.mode]; dirty = true;
  }));
  document.querySelectorAll('[data-palette]').forEach(button => button.addEventListener('click', () => {
    state.palette = button.dataset.palette;
    document.querySelectorAll('[data-palette]').forEach(b => { const active = b === button; b.classList.toggle('active', active); b.setAttribute('aria-pressed', active); });
    $('palette-name').textContent = button.getAttribute('aria-label'); recolor();
  }));
  function rangeStyle(el) { el.style.setProperty('--progress', `${(el.value - el.min) / (el.max - el.min) * 100}%`); }
  ['speed', 'detail'].forEach(id => rangeStyle($(id)));
  $('speed').addEventListener('input', e => { state.speed = Number(e.target.value); $('speed-value').textContent = `${state.speed.toFixed(1)}×`; rangeStyle(e.target); });
  $('detail').addEventListener('input', e => { state.detail = Number(e.target.value); $('detail-value').textContent = state.detail < 90 ? 'Abstract' : state.detail > 110 ? 'Detailed' : 'Balanced'; rangeStyle(e.target); clearTimeout(resizeTimer); resizeTimer = setTimeout(build, 60); });
  $('glow').addEventListener('change', e => { state.glow = e.target.checked; dirty = true; });
  $('pointer').addEventListener('change', e => { state.pointer = e.target.checked; if (!state.pointer) { pointer.presence = 0; ripples.length = 0; } dirty = true; });
  $('export').addEventListener('click', () => {
    if (!source) return toast('Choose a portrait first.');
    if (calibration) return toast('Finish or cancel eye setup before saving.');
    if (video) sampleFrame();
    draw(0);
    canvas.toBlob(blob => {
      if (!blob) return toast('Could not save the frame. Please try again.');
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = `living-ascii-${state.mode}-${Date.now()}.png`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000); toast('A moment, captured. Your PNG is ready.');
    }, 'image/png');
  });
  $('fullscreen').addEventListener('click', async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.querySelector('.preview').requestFullscreen(); }
    catch { toast('Fullscreen is not available in this browser.'); }
  });
  window.addEventListener('keydown', e => {
    if (e.target.closest('input, button, a, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space') { e.preventDefault(); $('play').click(); }
    if (e.key.toLowerCase() === 'r') replay();
    if (e.key.toLowerCase() === 's') { e.preventDefault(); $('export').click(); }
    if (e.key.toLowerCase() === 'c') $('calibrate').click();
    if (e.key === 'Escape') cancelCalibration();
  });
  reduced.addEventListener('change', () => { state.playing = !reduced.matches; reveal = 10; updatePlay(); });
  new ResizeObserver(() => { clearTimeout(resizeTimer); resizeTimer = setTimeout(build, 80); }).observe(stage);
  build(); updatePlay(); loadImage(window.SAMPLE_PORTRAIT || 'assets/muse.jpg', 'The muse', true);
  fpsStart = performance.now(); request = requestAnimationFrame(loop);
})();
