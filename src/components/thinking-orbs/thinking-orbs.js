/*
 * GAIP shared Canvas2D adapter of Libraries.dev Thinking Orbs.
 * Copyright (c) 2026 Jakub Antalik. MIT; complete terms in vendor/LICENSE.md.
 * Upstream commit: 387b049ca8fe97b5d72999b5bf61a19ab1ccff81.
 * Official shaping/morph and planning/weaving/braid geometry is retained below.
 * No React, DOM construction, CSS injection or runtime network dependency.
 */
(function () {
  'use strict';
  if (window.__GAIP_THINKING_ORBS__) return;
  var instances = new WeakMap();
  var LOGICAL_SIZE = 64;
  // Resolve the official profiles once; per-frame functions read these values only.
  var SHAPING_OPTS = Object.freeze({ rDot: 0.021 * 0.395, iconD: 0.702, rMin: 0.25, rSizeMul: 0.395, spread: 1.45 });
  // The public site labels its compact size=20 weaving chip "Agent planning".
  var PLANNING_OPTS = Object.freeze({ strandN: 6, turns: 3, ghostN: 17,
    rBase: 1.2 * 1.36, rDepth: 1.8 * 1.36, rsPow: 0.6, rMin: 0.3, rSizeMul: 1.36 });
  var VARIANTS = Object.freeze({
    shaping: Object.freeze({ upstreamState: 'shaping', mode: 'morph', presetSize: 64, baseSpeed: 2.405 }),
    planning: Object.freeze({ upstreamState: 'weaving', mode: 'braid', presetSize: 20, baseSpeed: 2.75 })
  });

/* @gaip-shaping-source:start */
function inkColor(w, alpha, dark, tint) {
  if (!tint) {
    const g = Math.round((dark ? 1 - w : w) * 255);
    return `rgba(${g},${g},${g},${alpha})`;
  }
  const ramp = (c) => Math.round(dark ? c * (1 - w) : c + (255 - c) * w);
  return `rgba(${ramp(tint.r)},${ramp(tint.g)},${ramp(tint.b)},${alpha})`;
}

/**
 * Painter: z-sort far→near, matte grayscale dots. On dark substrates the
 * ink value is mirrored (1 - white) so near dots read bright — the same
 * depth language on an inverted substrate.
 */
function paint(
  ctx,
  dots,
  dark,
  rMin = 0.3,
  tint
) {
  for (const d of dots) {
    const alpha = d.a ?? 1;
    const w = Math.min(1, Math.max(0, d.white));
    ctx.fillStyle = inkColor(w, alpha, dark, tint);
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function finalizeFrame(dots, lines, rMin = 0.3) {
  const visible = [];
  for (const d of dots) {
    if ((d.a ?? 1) < 0.02) continue;
    d.r = Math.max(rMin, d.r);
    visible.push(d);
  }
  visible.sort((a, b) => a.z - b.z);
  return { dots: visible, lines: lines.filter((l) => (l.a ?? 1) >= 0.02) };
}

// Morph: a dotted outline cycling circle → triangle → square → circle —
// the "shaping" state. Each shape is a continuous closed path
// parameterised by arc length (top-centre start, clockwise). Every
// frame the engine blends the two neighbouring paths, then lays the
// dots EVENLY along the blended outline — spacing stays uniform at
// every instant of the morph, holds and transitions alike. Plain
// circle fills only: no canvas/SVG filters, fully cross-browser.



function smoothE(x) {
  return x * x * (3 - 2 * x);
}

function polyPath(verts) {
  const V = verts.length;
  const L = [];
  let total = 0;
  for (let i = 0; i < V; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % V];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    L.push(l);
    total += l;
  }
  return (f) => {
    let target = f * total;
    let i = 0;
    while (target > L[i] && i < V - 1) {
      target -= L[i];
      i++;
    }
    const a = verts[i];
    const b = verts[(i + 1) % V];
    const ff = L[i] ? Math.min(1, target / L[i]) : 0;
    return [a[0] + (b[0] - a[0]) * ff, a[1] + (b[1] - a[1]) * ff];
  };
}

const CIRCLE = (f) => {
  const a = -Math.PI / 2 + f * 2 * Math.PI;
  return [Math.cos(a) * 0.24, Math.sin(a) * 0.24];
};
const TRIANGLE = polyPath([
  [0.0, -0.26],
  [0.24, 0.16],
  [-0.24, 0.16]
]);
// 5-vertex walk so the path STARTS at top-centre like the other shapes
const SQUARE = polyPath([
  [0, -0.2],
  [0.2, -0.2],
  [0.2, 0.2],
  [-0.2, 0.2],
  [-0.2, -0.2]
]);
const CYCLE = [CIRCLE, TRIANGLE, SQUARE];

// low floor keeps sparse outlines possible while never degenerating
function morphN(d) {
  return Math.max(6, Math.round(34 * d));
}

const HOLD = 1.4;
const MORPH = 0.9;
const SEG = HOLD + MORPH;

// This state was tuned in inkform, which paints it through a blur +
// threshold "goo" filter; we draw plain circles instead, since `ctx.filter`
// and SVG filter refs are not safe to rely on across Chrome / Safari /
// Firefox. The dot GEOMETRY is identical either way — the threshold just
// yields a hard edge where a plain fill has an antialiased one, so these
// dots read a touch softer than inkform's. Don't "correct" for that by
// shrinking the radius: it makes the mark genuinely smaller than the tuning.

const frameMorph = (size, t, o) => {
  const K = CYCLE.length;
  const tc = t % (SEG * K);
  // `shape` 0 / 1 / 2 holds one outline instead of cycling; anything else
  // (unset, or out of range) keeps the tuned circle → triangle → square loop
  const held = o.shape != null && o.shape >= 0 && o.shape < K ? Math.floor(o.shape) : -1;
  const k = held >= 0 ? held : Math.floor(tc / SEG);
  const local = held >= 0 ? t % SEG : tc - k * SEG;
  const m = held >= 0 ? 0 : local > HOLD ? smoothE((local - HOLD) / MORPH) : 0;
  const sprd = o.spread ?? 1;

  // blend the two shape PATHS at m, then measure the blended outline
  const pA = CYCLE[k];
  const pB = held >= 0 ? pA : CYCLE[(k + 1) % K];
  const M = 160;
  const pts = [];
  for (let i = 0; i < M; i++) {
    const f = i / M;
    const a = pA(f);
    const b = pB(f);
    pts.push([(a[0] + (b[0] - a[0]) * m) * sprd, (a[1] + (b[1] - a[1]) * m) * sprd]);
  }
  const L = [];
  let total = 0;
  for (let i = 0; i < M; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % M];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    L.push(l);
    total += l;
  }

  // dot radius depends ONLY on rDot (the size knob); the count sets the
  // gaps. Formed shapes breathe a little (uniform pulse).
  const n = morphN(o.iconD ?? 1);
  const re = (o.rDot ?? 0.021) * 1.35 * sprd;
  const pulse = 1 + 0.02 * Math.sin(local * 3.1);

  const dots = [];
  const c2 = size / 2;
  let seg = 0;
  let acc = 0;
  for (let k2 = 0; k2 < n; k2++) {
    const target = (k2 / n) * total;
    while (acc + L[seg] < target && seg < M - 1) {
      acc += L[seg];
      seg++;
    }
    const a = pts[seg];
    const b = pts[(seg + 1) % M];
    const f = L[seg] ? Math.min(1, (target - acc) / L[seg]) : 0;
    const x = (a[0] + (b[0] - a[0]) * f) * pulse;
    const y = (a[1] + (b[1] - a[1]) * f) * pulse;
    dots.push({
      x: c2 + x * size,
      y: c2 + y * size,
      z: 0,
      r: Math.max(0.35, re * size),
      white: 0.1
    });
  }
  return finalizeFrame(dots, [], o.rMin);
};
/* @gaip-shaping-source:end */

/* @gaip-planning-source:start */
function frac(x) {
  return x - Math.floor(x);
}

function fibDir(i, n) {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const y = 1 - (2 * (i + 0.5)) / n;
  const rad = Math.sqrt(1 - y * y);
  const a = i * golden;
  return [rad * Math.cos(a), y, rad * Math.sin(a)];
}

function makeProj(yaw, tilt, cx, cy, scale) {
  const st = Math.sin(tilt);
  const ct = Math.cos(tilt);
  const sy = Math.sin(yaw);
  const cyw = Math.cos(yaw);
  return (x, y, z) => {
    const x1 = x * cyw + z * sy;
    const z1 = -x * sy + z * cyw;
    const y1 = y * ct - z1 * st;
    const z2 = y * st + z1 * ct;
    return [cx + x1 * scale, cy - y1 * scale, z2];
  };
}

function radiusScale(size, pow) {
  return (size / 300) ** pow;
}

// Braid: three strands plait around the sphere — the "weaving" state.
// Each strand runs pole to pole on a helix, and a radial breathing term
// makes them trade places, reading as the over/under of a plait.


const frameBraid = (size, t, o) => {
  const cx = size / 2;
  const cy = size / 2;
  const R = (size / 2) * 0.76;
  const pt = makeProj(t * 0.4, 0.3, cx, cy, 1);
  const rs = radiusScale(size, o.rsPow ?? 0.6);

  const dots = [];
  const ghostN = o.ghostN ?? 150;
  for (let i = 0; i < ghostN; i++) {
    const d = fibDir(i, ghostN);
    const [px, py, z] = pt(d[0] * R, d[1] * R, d[2] * R);
    const depth = (z / R + 1) / 2;
    dots.push({ x: px, y: py, z, r: 0.8 * rs, white: 0.78, a: 0.1 + 0.22 * depth });
  }

  const strandN = o.strandN ?? 52;
  const turns = o.turns ?? 3;
  for (let s = 0; s < 3; s++) {
    const phase = (s / 3) * 2 * Math.PI;
    for (let i = 0; i < strandN; i++) {
      // u walks pole to pole; the frac() drift slides the whole strand along
      const u = (frac(i / strandN + t * 0.045) * 2 - 1) * 0.96;
      const surf = Math.sqrt(Math.max(0, 1 - u * u));
      const endFade = Math.min(1, (1 - Math.abs(u)) / 0.1);
      const a = u * Math.PI * turns + phase;
      // radial breathing: strands trade places — the over/under of a plait
      const weave = 1 + 0.075 * Math.sin(u * Math.PI * turns * 2 + phase * 2 + t * 0.8);
      const rr = surf * R * weave;
      const [px, py, zr] = pt(Math.cos(a) * rr, u * R * weave, Math.sin(a) * rr);
      const depth = (zr / R + 1) / 2;
      dots.push({
        x: px,
        y: py,
        z: zr,
        r: ((o.rBase ?? 1.2) + (o.rDepth ?? 1.8) * depth) * rs,
        white: 0.55 - 0.45 * depth,
        a: endFade * (0.45 + 0.55 * depth)
      });
    }
  }
  return finalizeFrame(dots, [], o.rMin);
};
/* @gaip-planning-source:end */

  function tintFromHex(value) {
    if (typeof value !== 'string') return null;
    var match = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!match) return null;
    var hex = match[1];
    if (hex.length === 3) hex = hex.replace(/./g, function (c) { return c + c; });
    var number = parseInt(hex, 16);
    return { r: (number >> 16) & 255, g: (number >> 8) & 255, b: number & 255 };
  }

  function mount(canvas, options) {
    if (!canvas || typeof canvas.getContext !== 'function' || instances.has(canvas)) return null;
    options = options || {};
    var variant = options.variant === undefined ? 'shaping' : options.variant;
    if (variant !== 'shaping' && variant !== 'planning') return null;
    var profile = VARIANTS[variant];
    var color = options.color === undefined ? '#111111' : options.color;
    var tint = tintFromHex(color), speed = options.speed === undefined ? 1 : Number(options.speed);
    if (!tint || !Number.isFinite(speed) || speed < 0) return null;
    var doc = canvas.ownerDocument || window.document;
    if (!doc || typeof doc.addEventListener !== 'function') return null;
    var ctx = null, raf = null, requestSerial = 0, last = null, elapsed = 0, renderedFrames = 0, geometryTime = 0;
    var width = 0, height = 0, pixelRatio = 1, visible = true, destroyed = false, started = false, notified = false;
    var media = null, reduce = false, paused = !!options.paused, resizeObserver = null, intersection = null;
    var listeners = [];
    function listen(target, name, callback) {
      if (!target || typeof target.addEventListener !== 'function') return;
      target.addEventListener(name, callback);
      listeners.push(function () { target.removeEventListener(name, callback); });
    }
    function getState() {
      return Object.freeze({ destroyed: destroyed, animating: raf !== null, visible: visible,
        reducedMotion: reduce, paused: paused, renderedFrames: renderedFrames, time: geometryTime,
        elapsedSeconds: elapsed, width: width, height: height, pixelRatio: pixelRatio,
        logicalSize: LOGICAL_SIZE, variant: variant, upstreamState: profile.upstreamState,
        state: profile.upstreamState, mode: profile.mode, presetSize: profile.presetSize,
        color: color, speed: speed, baseSpeed: profile.baseSpeed });
    }
    function stop() {
      requestSerial++;
      if (raf !== null) { try { window.cancelAnimationFrame(raf); } catch (_) {} raf = null; }
      last = null;
    }
    function destroy() {
      if (destroyed) return;
      destroyed = true; stop();
      if (resizeObserver) { try { resizeObserver.disconnect(); } catch (_) {} }
      if (intersection) { try { intersection.disconnect(); } catch (_) {} }
      listeners.splice(0).forEach(function (remove) { try { remove(); } catch (_) {} });
      instances.delete(canvas);
      // Release the backing store without changing CSS geometry or another owner.
      try { canvas.width = 0; canvas.height = 0; } catch (_) {}
      ctx = null;
    }
    var controller = Object.freeze({ destroy: destroy, getState: getState });
    function unavailable(reason) {
      if (destroyed) return;
      destroy();
      if (started && !notified && typeof options.onUnavailable === 'function') {
        notified = true;
        try { options.onUnavailable(reason); } catch (_) { /* Visual failure cannot block the form. */ }
      }
    }
    function canRun() { return !destroyed && visible && !doc.hidden && doc.visibilityState !== 'hidden' && width > 0 && height > 0; }
    function canAnimate() { return canRun() && !reduce && !paused && speed > 0; }
    function draw(time) {
      if (destroyed || !ctx || width <= 0 || height <= 0) return false;
      try {
        if (typeof ctx.isContextLost === 'function' && ctx.isContextLost()) { unavailable('context-lost'); return false; }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        var scale = Math.min(canvas.width, canvas.height) / LOGICAL_SIZE;
        ctx.setTransform(scale, 0, 0, scale, (canvas.width - scale * LOGICAL_SIZE) / 2, (canvas.height - scale * LOGICAL_SIZE) / 2);
        var result = variant === 'planning' ? frameBraid(profile.presetSize, time, PLANNING_OPTS)
          : frameMorph(profile.presetSize, time, SHAPING_OPTS);
        // Preserve the original 20px nonlinear radius tuning and minimum floor:
        // normalize the completed frame, never substitute 64 into its generator.
        var normalize = LOGICAL_SIZE / profile.presetSize;
        if (normalize !== 1) result.dots.forEach(function (dot) {
          dot.x *= normalize; dot.y *= normalize; dot.z *= normalize; dot.r *= normalize;
        });
        paint(ctx, result.dots, false, 0.3, tint);
        geometryTime = time; renderedFrames++;
        return true;
      } catch (_) { unavailable('draw-failed'); return false; }
    }
    function staticTime() { return reduce ? 0.6 : elapsed * profile.baseSpeed * speed; }
    function schedule() {
      if (!canAnimate() || raf !== null) return;
      var serial = ++requestSerial;
      try { raf = window.requestAnimationFrame(function (stamp) { if (!destroyed && serial === requestSerial) frame(stamp); }); }
      catch (_) { unavailable('animation-unavailable'); }
    }
    function frame(stamp) {
      raf = null;
      if (!canAnimate()) { last = null; return; }
      if (last !== null && Number.isFinite(stamp)) elapsed += Math.min(0.25, Math.max(0, (stamp - last) / 1000));
      last = Number.isFinite(stamp) ? stamp : null;
      if (draw(elapsed * profile.baseSpeed * speed)) schedule();
    }
    function wake(redraw) {
      if (!canRun()) { stop(); return; }
      if (redraw || !renderedFrames || !canAnimate()) {
        if (!draw(staticTime())) return;
      }
      if (canAnimate()) schedule(); else stop();
    }
    function resize() {
      if (destroyed) return;
      try {
        var rect = canvas.getBoundingClientRect();
        width = Math.max(0, Number(canvas.clientWidth || rect.width) || 0);
        height = Math.max(0, Number(canvas.clientHeight || rect.height) || 0);
        pixelRatio = Math.min(2, Math.max(1, Number(window.devicePixelRatio) || 1));
        var nextWidth = Math.max(1, Math.round(width * pixelRatio)), nextHeight = Math.max(1, Math.round(height * pixelRatio));
        if (canvas.width !== nextWidth) canvas.width = nextWidth;
        if (canvas.height !== nextHeight) canvas.height = nextHeight;
        wake(true);
      } catch (_) { unavailable('resize-failed'); }
    }
    function onVisibility() { stop(); wake(false); }
    function onMotion() { if (destroyed) return; reduce = !!media.matches; stop(); wake(true); }
    function onContextLost(event) { if (event && event.preventDefault) event.preventDefault(); unavailable('context-lost'); }
    try {
      ctx = canvas.getContext('2d', { alpha: true });
      if (!ctx) { destroy(); return null; }
      media = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
      reduce = !!(media && media.matches);
      if (media && media.addEventListener) listen(media, 'change', onMotion);
      else if (media && media.addListener) { media.addListener(onMotion); listeners.push(function () { media.removeListener(onMotion); }); }
      listen(doc, 'visibilitychange', onVisibility);
      listen(window, 'resize', resize);
      listen(canvas, 'contextlost', onContextLost);
      if (window.ResizeObserver) { resizeObserver = new window.ResizeObserver(resize); resizeObserver.observe(canvas); }
      if (window.IntersectionObserver) {
        intersection = new window.IntersectionObserver(function (entries) {
          if (destroyed) return;
          var entry = entries.find(function (item) { return !item.target || item.target === canvas; });
          if (!entry) return;
          visible = !!entry.isIntersecting; stop();
          // Becoming visible may also reveal a formerly zero-sized canvas.
          // Remeasure here even when ResizeObserver is unavailable.
          if (visible) resize(); else wake(false);
        });
        intersection.observe(canvas);
      }
      instances.set(canvas, controller);
      resize();
      if (destroyed) return null;
      started = true;
      return controller;
    } catch (_) { destroy(); return null; }
  }
  window.__GAIP_THINKING_ORBS__ = Object.freeze({
    mount: mount,
    getState: function (canvas) { var controller = instances.get(canvas); return controller ? controller.getState() : null; }
  });
}());
