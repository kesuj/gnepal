(function () {
  'use strict';
  var $ = function (q, el) { return (el || document).querySelector(q); };
  var all = function (q, el) { return Array.prototype.slice.call((el || document).querySelectorAll(q)); };
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var NS = 'http://www.w3.org/2000/svg';
  var fmt = function (n) { return Math.round(n).toLocaleString('en-US'); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var el = function (name, attrs, parent) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  };

  /* =====================================================================
     The span. Ground: SRTM profile across the Bhote Koshi (js/valley.js).
     Everything is computed in metres, then drawn at one scale for x and z.
     ===================================================================== */
  var V = window.GN_VALLEY;
  var figure = $('#span');
  if (V && figure) (function () {
    var stage = $('#span-stage'), svg = $('#span-svg'), droneBtn = $('#drone');
    var status = $('#span-status'), roLine = $('#ro-line'), roGap = $('#ro-gap'), roAlt = $('#ro-alt');
    var autoBtn = $('#autofly'), restartBtn = $('#restart');
    var gLevels = $('#levels'), gLevelLabels = $('#level-labels'), gSamples = $('#samples'), gRiver = $('#river'), gTowers = $('#towers');
    var pTerrain = $('#terrain'), pEdge = $('#terrain-edge'), pBack = $('#ridge-back'), hint = $('#drone-hint');
    var lPilot = $('#line-pilot'), lRope = $('#line-rope'), lSteel = $('#line-steel'), lCond = $('#line-conductor'), lCur = $('#line-current'), lGlow = $('#line-conductor-glow');
    var gTarget = $('#target'), gSnag = $('#snag');

    var Z = V.z, STEP = V.step, N = Z.length;
    var RIVER = Math.min.apply(null, Z), RIVER_I = Z.indexOf(RIVER);
    var IA = 27, IB = 63;                    // tower sites, profile samples
    var ZTOP = 2440;                         // sky kept in view, m
    var SAG_FLY = 80;                        // pilot line sag over the full span while flying, m
    var SAG_STRUNG = 34;                     // sag once it sits in both pulleys, m
    var HOOK = 10;                           // px from drone centre down to the hook

    var W, H, s, xc, yRiver, towerM, spanM;
    var A = { x: 0, z: 0 }, B = { x: 0, z: 0 };   // pulleys, metres
    var D = { x: 0, z: 0 };                        // drone centre, metres
    var mode = 'fly', snagged = false, near = false, placed = false;
    var timers = [], raf = 0, kSag = 0;

    function ground(x) {
      var f = x / STEP;
      if (f <= 0) return Z[0];
      if (f >= N - 1) return Z[N - 1];
      var i = Math.floor(f), t = f - i;
      return Z[i] * (1 - t) + Z[i + 1] * t;
    }
    function px(x) { return W / 2 + (x - xc) * s; }
    function py(z) { return yRiver - (z - RIVER) * s; }
    function mx(X) { return (X - W / 2) / s + xc; }
    function mz(Y) { return RIVER + (yRiver - Y) / s; }

    function say(text, refused) {
      if (status.textContent !== text) status.textContent = text;
      status.classList.toggle('refused', !!refused);
    }

    /* ---------- static drawing ---------- */
    function towerPath(X, baseY, h, dir) {
      var bw = h * 0.13, ww = h * 0.05, tw = h * 0.04;
      var yW = baseY - h * 0.6, yT = baseY - h;
      var lx = function (y) { // half width of the body at height y
        if (y >= yW) return bw + (ww - bw) * (baseY - y) / (baseY - yW);
        return ww + (tw - ww) * (yW - y) / (yW - yT);
      };
      var d = 'M' + (X - bw) + ' ' + baseY + 'L' + (X - ww) + ' ' + yW + 'L' + (X - tw) + ' ' + (yT + h * 0.06) + 'L' + X + ' ' + yT +
              'L' + (X + tw) + ' ' + (yT + h * 0.06) + 'L' + (X + ww) + ' ' + yW + 'L' + (X + bw) + ' ' + baseY;
      var lv = [0, 0.15, 0.3, 0.45, 0.6, 0.72];
      for (var i = 0; i < lv.length - 1; i++) {
        var y1 = baseY - h * lv[i], y2 = baseY - h * lv[i + 1];
        var a = lx(y1), b = lx(y2);
        d += 'M' + (X - a) + ' ' + y1 + 'L' + (X + b) + ' ' + y2 + 'M' + (X + a) + ' ' + y1 + 'L' + (X - b) + ' ' + y2;
      }
      var arms = [[0.68, 0.22], [0.8, 0.19], [0.92, 0.22]], tip = null;
      arms.forEach(function (r, j) {
        var y = baseY - h * r[0], L = h * r[1], hw = lx(y);
        d += 'M' + (X - L) + ' ' + y + 'L' + (X + L) + ' ' + y;
        d += 'M' + (X - hw) + ' ' + (y - h * 0.05) + 'L' + (X - L) + ' ' + y + 'M' + (X + hw) + ' ' + (y - h * 0.05) + 'L' + (X + L) + ' ' + y;
        if (j === 2) tip = { x: X + dir * L, y: y };
      });
      // insulator string down to the stringing pulley
      d += 'M' + tip.x + ' ' + tip.y + 'L' + tip.x + ' ' + (tip.y + h * 0.09);
      return { d: d, pulley: { x: tip.x, y: tip.y + h * 0.09 + 3 } };
    }

    function drawStatic() {
      var x0 = mx(-4), x1 = mx(W + 4);
      // terrain
      var pts = [], i;
      pts.push([px(x0), py(ground(x0))]);
      for (i = 0; i < N; i++) {
        var x = i * STEP;
        if (x > x0 && x < x1) pts.push([px(x), py(Z[i])]);
      }
      pts.push([px(x1), py(ground(x1))]);
      var edge = 'M' + pts.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L');
      pEdge.setAttribute('d', edge);
      pTerrain.setAttribute('d', edge + 'L' + (W + 4) + ' ' + (H + 4) + 'L-4 ' + (H + 4) + 'Z');
      if (V.back) {
        var bk = [];
        for (i = 0; i < V.back.length; i++) { var bx = i * STEP; if (bx > x0 - STEP && bx < x1 + STEP) bk.push(px(bx).toFixed(1) + ' ' + py(V.back[i]).toFixed(1)); }
        pBack.setAttribute('d', 'M' + bk.join('L') + 'L' + (W + 4) + ' ' + (H + 4) + 'L-4 ' + (H + 4) + 'Z');
        all('#haze, #haze-line').forEach(function (g) { g.setAttribute('y2', Math.round(H * 0.42)); });
      }
      // SRTM sample ticks: one per elevation value
      gSamples.textContent = '';
      for (i = 0; i < N; i++) {
        var X = px(i * STEP);
        if (X < -2 || X > W + 2) continue;
        var Y = py(Z[i]);
        el('line', { x1: X.toFixed(1), y1: (Y + 2).toFixed(1), x2: X.toFixed(1), y2: (Y + 7).toFixed(1) }, gSamples);
      }
      // levels
      gLevels.textContent = ''; gLevelLabels.textContent = '';
      [1800, 2000, 2200, 2400].forEach(function (lev) {
        var Y = py(lev);
        if (Y < 14 || Y > H - 10) return;
        el('line', { x1: 0, y1: Y, x2: W, y2: Y }, gLevels);
        if (W < 640) return;
        var t = el('text', { x: W - 10, y: Y - 6, 'text-anchor': 'end' }, gLevelLabels);
        t.textContent = fmt(lev) + ' m';
      });
      // river
      gRiver.textContent = '';
      var rx = px(RIVER_I * STEP), ry = py(RIVER);
      el('path', { d: 'M' + (rx - 7) + ' ' + (ry - 1) + 'H' + (rx + 7) }, gRiver);
      var t1 = el('text', { x: rx + 14, y: ry + 22 }, gRiver); t1.textContent = 'Bhote Koshi, ' + fmt(RIVER) + ' m';
      if (W > 560) { var t2 = el('text', { x: rx + 14, y: ry + 40, 'class': 'ne', lang: 'ne' }, gRiver); t2.textContent = 'भोटेकोसी'; }
      // towers
      gTowers.textContent = '';
      var hp = Math.max(45 * s, 34);
      towerM = hp / s;
      [[IA, 1, 'Tower 1'], [IB, -1, 'Tower 2']].forEach(function (tw, j) {
        var X = px(tw[0] * STEP), baseY = py(Z[tw[0]]);
        var T = towerPath(X, baseY, hp, tw[1]);
        el('path', { d: T.d }, gTowers);
        el('circle', { 'class': 'pulley', cx: T.pulley.x, cy: T.pulley.y, r: 3.2 }, gTowers);
        var lab = el('text', { x: X, y: baseY + 26, 'text-anchor': 'middle', 'class': 't-name' }, gTowers);
        lab.textContent = tw[2];
        var lab2 = el('text', { x: X, y: baseY + 43, 'text-anchor': 'middle' }, gTowers);
        lab2.textContent = fmt(Z[tw[0]]) + ' m';
        var P = { x: mx(T.pulley.x), z: mz(T.pulley.y) };
        if (j === 0) A = P; else B = P;
      });
      spanM = B.x - A.x;
      kSag = SAG_FLY / (spanM * spanM);
      gTarget.setAttribute('transform', 'translate(' + px(B.x).toFixed(1) + ' ' + py(B.z).toFixed(1) + ')');
    }

    function layout() {
      W = stage.clientWidth; H = stage.clientHeight;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      var narrow = W < 700;
      var spanGuess = (IB - IA) * STEP;
      yRiver = H - (narrow ? 34 : 44);
      var dataW = (N - 1) * STEP;
      s = Math.min(W / (spanGuess * (narrow ? 1.2 : 1.5)), (yRiver - 18) / (ZTOP - RIVER));
      s = Math.max(s, W / (dataW * 0.98));
      var half = W / (2 * s);
      xc = clamp((IA + IB) / 2 * STEP, half, dataW - half);
      drawStatic();
      if (!placed) { resetDrone(); placed = true; }
      if (mode === 'fly') { limitDrone(); drawFly(); }
      else drawStrung(currentSag);
    }

    /* ---------- the line ---------- */
    function hookZ() { return D.z - HOOK / s; }
    // parabola between two points with mid-span sag; returns metres samples
    function hang(x1, z1, x2, z2, sag, n) {
      var out = [];
      for (var i = 0; i <= n; i++) {
        var t = i / n;
        out.push([x1 + (x2 - x1) * t, z1 + (z2 - z1) * t - 4 * sag * t * (1 - t)]);
      }
      return out;
    }
    function pathOf(ptsM) {
      return 'M' + ptsM.map(function (p) { return px(p[0]).toFixed(1) + ' ' + py(p[1]).toFixed(1); }).join('L');
    }
    function lengthOf(ptsM) {
      var L = 0;
      for (var i = 1; i < ptsM.length; i++) L += Math.hypot(ptsM[i][0] - ptsM[i - 1][0], ptsM[i][1] - ptsM[i - 1][1]);
      return L;
    }

    function drawFly() {
      var hx = D.x, hz = hookZ();
      var L = Math.abs(hx - A.x);
      var sag = kSag * L * L;
      var pts = hang(A.x, A.z, hx, hz, sag, 64);
      var minGap = Infinity, contact = null;
      for (var i = 0; i < pts.length; i++) {
        var g = ground(pts[i][0]);
        var gap = pts[i][1] - g;
        if (gap < minGap) minGap = gap;
        if (gap < 0.5) { if (!contact) contact = pts[i]; pts[i][1] = g + 0.5; }
      }
      lPilot.setAttribute('d', pathOf(pts));
      var wasSnag = snagged;
      snagged = !!contact;
      figure.classList.toggle('snagged', snagged);
      if (contact) gSnag.setAttribute('transform', 'translate(' + px(contact[0]).toFixed(1) + ' ' + py(contact[1]).toFixed(1) + ')');

      // drone
      droneBtn.style.transform = 'translate(' + px(D.x).toFixed(1) + 'px,' + py(D.z).toFixed(1) + 'px)';
      hint.style.transform = 'translate(' + (px(D.x) + 50).toFixed(1) + 'px,' + (py(D.z) - 14).toFixed(1) + 'px)';
      // readouts
      roLine.textContent = fmt(lengthOf(pts)) + ' m';
      roGap.textContent = snagged ? 'Touching' : fmt(Math.max(0, minGap)) + ' m';
      roAlt.innerHTML = fmt(D.z) + ' m<small>' + fmt(D.z - ground(D.x)) + ' m above the ground below</small>';

      var dx = px(hx) - px(B.x), dy = py(hz) - py(B.z);
      var wasNear = near;
      near = Math.hypot(dx, dy) < 24;
      figure.classList.toggle('near', near);

      if (mode !== 'fly' || flying) return;
      if (near) say(usingKeys ? 'Over the pulley. Press Enter to drop the line in.' : 'Over the pulley. Let go to drop the line in.');
      else if (snagged) say('The line is dragging on the slope. Climb until it lifts clear.', true);
      else if (wasSnag || wasNear) say('Clear of the ground. Keep going to the ring on tower 2.');
    }

    function limitDrone() {
      var xmin = A.x + 26 / s, xmax = mx(W - 30);
      D.x = clamp(D.x, xmin, xmax);
      var zmin = ground(D.x) + 30 / s, zmax = mz(24);
      // never let the drone sit inside a ridge between it and the edge of the frame
      D.z = clamp(D.z, zmin, Math.max(zmin, zmax));
    }

    function resetDrone() {
      D.x = A.x + 46 / s;
      D.z = A.z + (HOOK + 34) / s;
    }

    /* ---------- dragging and keys ---------- */
    var dragging = false, offX = 0, offY = 0, usingKeys = false, flying = false;
    var moveTimer = 0;
    function spin(on) { droneBtn.classList.toggle('moving', on && !calm); }
    droneBtn.addEventListener('pointerdown', function (e) {
      if (mode !== 'fly') return;
      flying = false; // grabbing the drone takes over from "Fly it for me"
      dragging = true; usingKeys = false; figure.classList.add('touched', 'dragging'); spin(true);
      droneBtn.setPointerCapture(e.pointerId);
      droneBtn.classList.remove('idle');
      var r = stage.getBoundingClientRect();
      offX = e.clientX - r.left - px(D.x);
      offY = e.clientY - r.top - py(D.z);
      e.preventDefault();
    });
    droneBtn.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var r = stage.getBoundingClientRect();
      var X = e.clientX - r.left - offX, Y = e.clientY - r.top - offY;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () {
        D.x = mx(X); D.z = mz(Y);
        limitDrone(); drawFly();
      });
    });
    function endDrag() {
      if (!dragging) return;
      dragging = false; figure.classList.remove('dragging'); spin(false);
      if (near) tryDrop();
    }
    droneBtn.addEventListener('pointerup', endDrag);
    droneBtn.addEventListener('pointercancel', function () { dragging = false; figure.classList.remove('dragging'); spin(false); });
    droneBtn.addEventListener('keydown', function (e) {
      if (mode !== 'fly') return;
      if (flying && /^Arrow/.test(e.key)) flying = false; // keys take over too
      var k = e.key, step = (e.shiftKey ? 48 : 12) / s;
      if (k === 'ArrowLeft') D.x -= step;
      else if (k === 'ArrowRight') D.x += step;
      else if (k === 'ArrowUp') D.z += step;
      else if (k === 'ArrowDown') D.z -= step;
      else if (k === 'Enter' || k === ' ') { e.preventDefault(); tryDrop(true); return; }
      else return;
      e.preventDefault();
      usingKeys = true; figure.classList.add('touched');
      droneBtn.classList.remove('idle');
      spin(true); clearTimeout(moveTimer); moveTimer = setTimeout(function () { spin(false); }, 700);
      limitDrone(); drawFly();
    });

    function tryDrop(fromKey) {
      if (mode !== 'fly') return;
      if (!near) { if (fromKey) say('Not over the pulley yet. Fly to the ring on tower 2 first.', true); return; }
      pullThrough();
    }

    /* ---------- after the drop: rope, steel rope, conductor ---------- */
    var currentSag = SAG_STRUNG;
    function strungPts(sag) { return hang(A.x, A.z, B.x, B.z, sag, 72); }
    function drawStrung(sag) {
      var d = pathOf(strungPts(sag));
      [lPilot, lRope, lSteel, lCond, lCur, lGlow].forEach(function (p) { p.setAttribute('d', d); });
      droneBtn.style.transform = 'translate(' + px(D.x).toFixed(1) + 'px,' + py(D.z).toFixed(1) + 'px)';
    }
    function drawIn(path, ms) {
      var L = path.getTotalLength();
      path.style.transition = 'none';
      path.style.strokeDasharray = L + ' ' + L;
      path.style.strokeDashoffset = calm ? 0 : L;
      path.getBoundingClientRect();
      path.style.transition = 'stroke-dashoffset ' + ms + 'ms cubic-bezier(.45,0,.2,1)';
      path.style.strokeDashoffset = 0;
    }
    function later(fn, ms) { timers.push(setTimeout(fn, calm ? 0 : ms)); }

    function pullThrough() {
      mode = 'pulling'; spin(true);
      figure.classList.add('pulling');
      figure.classList.remove('near', 'snagged');
      droneBtn.classList.remove('idle');
      autoBtn.hidden = true;
      var startSag = kSag * Math.pow(B.x - A.x, 2);
      var t0 = performance.now(), dur = calm ? 1 : 650;
      var lift = D.z;
      (function settle(now) {
        var t = clamp((now - t0) / dur, 0, 1), e = 1 - Math.pow(1 - t, 3);
        currentSag = startSag + (SAG_STRUNG - startSag) * e;
        D.z = lift + (70 / s) * e;
        drawStrung(currentSag);
        if (t < 1) requestAnimationFrame(settle);
      })(t0);
      say('Pilot line in the pulley on tower 2. The crew ties a pilot rope to it and pulls it through.');
      roGap.textContent = fmt(minGapStrung()) + ' m';
      roLine.textContent = fmt(lengthOf(strungPts(SAG_STRUNG))) + ' m';
      later(function () { figure.classList.add('pulled-rope'); drawIn(lRope, 1100); }, 700);
      later(function () { say('Then a steel pulling rope, through the same pulleys.'); figure.classList.add('pulled-steel'); drawIn(lSteel, 1100); }, 1950);
      later(function () { say('Last, the conductor, pulled through under tension.'); figure.classList.add('pulled-conductor'); drawIn(lCond, 1300); }, 3200);
      later(function () {
        mode = 'done'; spin(false);
        figure.classList.remove('pulling');
        figure.classList.add('done', 'live');
        var brand = $('.brand'); if (brand && !calm) { brand.classList.remove('charged'); void brand.offsetWidth; brand.classList.add('charged'); }
        say('The conductor is in, ' + fmt((IB - IA) * STEP) + ' m across the valley. It started with a line light enough for a drone to carry.');
        restartBtn.hidden = false;
        [lRope, lSteel, lCond].forEach(function (p) { p.style.transition = 'none'; p.style.strokeDasharray = ''; p.style.strokeDashoffset = ''; });
      }, 4700);
    }
    function minGapStrung() {
      var pts = strungPts(SAG_STRUNG), m = Infinity;
      pts.forEach(function (p) { m = Math.min(m, p[1] - ground(p[0])); });
      return m;
    }

    function restart() {
      timers.forEach(clearTimeout); timers = [];
      mode = 'fly'; flying = false; currentSag = SAG_STRUNG;
      figure.classList.remove('pulling', 'done', 'live', 'pulled-rope', 'pulled-steel', 'pulled-conductor', 'near', 'snagged');
      [lRope, lSteel, lCond].forEach(function (p) { p.style.transition = 'none'; p.style.strokeDasharray = ''; p.style.strokeDashoffset = ''; });
      lCur.setAttribute('d', ''); lGlow.setAttribute('d', '');
      resetDrone(); limitDrone(); drawFly();
      if (!calm) droneBtn.classList.add('idle');
      autoBtn.hidden = false; restartBtn.hidden = true;
      say('Drag the drone to the ring on tower 2. The pilot line is tied off at tower 1, so keep it clear of the slope.');
    }

    /* ---------- fly it for me ---------- */
    function autofly() {
      if (mode !== 'fly' || flying) return;
      flying = true; figure.classList.add('touched');
      droneBtn.classList.remove('idle'); spin(true);
      say('Climbing first, so the line hangs clear of the slope, then across.');
      var P0 = { x: D.x, z: D.z };
      var P3 = { x: B.x, z: B.z + HOOK / s };
      var P1 = { x: A.x + spanM * 0.22, z: Math.max(D.z, A.z) + 150 };
      var P2 = { x: B.x - spanM * 0.2, z: P3.z + 190 };
      var t0 = performance.now(), dur = calm ? 1 : 4400;
      (function step(now) {
        if (!flying) { if (!dragging) spin(false); return; }
        var t = clamp((now - t0) / dur, 0, 1);
        var e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        var u = 1 - e;
        D.x = u * u * u * P0.x + 3 * u * u * e * P1.x + 3 * u * e * e * P2.x + e * e * e * P3.x;
        D.z = u * u * u * P0.z + 3 * u * u * e * P1.z + 3 * u * e * e * P2.z + e * e * e * P3.z;
        drawFly();
        if (t < 1) requestAnimationFrame(step);
        else { flying = false; spin(false); if (near && !snagged) pullThrough(); else say('Over to you: drag the drone to the ring on tower 2.'); }
      })(t0);
    }

    autoBtn.addEventListener('click', autofly);
    $('#hint-fly').addEventListener('click', autofly);
    restartBtn.addEventListener('click', function () { restart(); droneBtn.focus({ preventScroll: true }); });

    var rt = 0;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(layout, 80); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
    layout();
    if (!calm) droneBtn.classList.add('idle');
  })();

  /* =====================================================================
     Rasuwa: fly the survey. North-south lines, back and forth.
     ===================================================================== */
  var sweep = $('#sweep');
  if (sweep) (function () {
    var VW = 1068, VH = 927, NS_ = 9, sw = VW / NS_;
    var range = $('#survey'), out = $('#survey-out'), btn = $('#fly-survey');
    var covers = [], i;
    for (i = 0; i < NS_; i++) covers.push(el('rect', { 'class': 'cover', x: (i * sw).toFixed(2), y: 0, width: sw.toFixed(2), height: VH }, sweep));
    // the flight path: down strip 0, across, up strip 1, ...
    var d = '', legs = [];
    for (i = 0; i < NS_; i++) {
      var cx = i * sw + sw / 2, down = i % 2 === 0;
      var y1 = down ? 0 : VH, y2 = down ? VH : 0;
      d += (i === 0 ? 'M' : 'L') + cx.toFixed(1) + ' ' + y1 + 'L' + cx.toFixed(1) + ' ' + y2;
      legs.push({ cx: cx, down: down });
    }
    var total = NS_ * VH + (NS_ - 1) * sw;
    var done = el('path', { 'class': 'path-done', d: d }, sweep);
    var ring = el('circle', { 'class': 'uav-ring', r: 15 }, sweep);
    var uav = el('circle', { 'class': 'uav', r: 5 }, sweep);
    done.style.strokeDasharray = total + ' ' + total;

    function set(p) { // p from 0 to 1
      var f = p * NS_;
      for (var k = 0; k < NS_; k++) {
        var fk = clamp(f - k, 0, 1), leg = legs[k], c = covers[k];
        if (leg.down) { c.setAttribute('y', (fk * VH).toFixed(1)); c.setAttribute('height', ((1 - fk) * VH).toFixed(1)); }
        else { c.setAttribute('y', 0); c.setAttribute('height', ((1 - fk) * VH).toFixed(1)); }
      }
      var k2 = Math.min(NS_ - 1, Math.floor(f)), fr = clamp(f - k2, 0, 1);
      var lg = legs[k2], y = lg.down ? fr * VH : VH - fr * VH;
      var flown = k2 * VH + k2 * sw + fr * VH;
      done.style.strokeDashoffset = (total - flown).toFixed(1);
      uav.setAttribute('cx', lg.cx.toFixed(1)); uav.setAttribute('cy', y.toFixed(1));
      ring.setAttribute('cx', lg.cx.toFixed(1)); ring.setAttribute('cy', y.toFixed(1));
      sweep.classList.toggle('finished', p >= 1);
      range.value = Math.round(p * 100);
      out.textContent = Math.round(p * 100) + '%';
    }
    var anim = 0;
    function play() {
      cancelAnimationFrame(anim);
      var start = Number(range.value) >= 100 ? 0 : Number(range.value) / 100;
      var t0 = performance.now(), dur = 7000 * (1 - start);
      (function step(now) {
        var t = clamp((now - t0) / dur, 0, 1);
        set(start + (1 - start) * t);
        if (t < 1) anim = requestAnimationFrame(step);
      })(t0);
    }
    range.addEventListener('input', function () { cancelAnimationFrame(anim); set(Number(range.value) / 100); });
    btn.addEventListener('click', play);
    if (calm || !('IntersectionObserver' in window)) { set(1); return; }
    set(0);
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { io.disconnect(); play(); } });
    }, { threshold: 0.45 });
    io.observe($('.ortho-stage'));
  })();

  /* =====================================================================
     Lab bench: rings on the photograph
     ===================================================================== */
  var note = $('#bench-note');
  if (note) (function () {
    var rings = all('.ring'), idle = note.textContent;
    rings.forEach(function (r) {
      r.addEventListener('click', function () {
        var on = r.getAttribute('aria-pressed') !== 'true';
        rings.forEach(function (o) { o.setAttribute('aria-pressed', 'false'); });
        r.setAttribute('aria-pressed', on ? 'true' : 'false');
        note.textContent = on ? r.dataset.note : idle;
      });
    });
  })();

  /* =====================================================================
     School year: four terms on the Nepali months
     ===================================================================== */
  var tabs = all('.terms [role="tab"]');
  if (tabs.length) (function () {
    var months = all('.months li');
    function pick(i, focus) {
      tabs.forEach(function (t, j) {
        var on = i === j;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        $('#' + t.getAttribute('aria-controls')).hidden = !on;
      });
      months.forEach(function (m, j) { m.classList.toggle('on', Math.floor(j / 3) === i); });
      if (focus) tabs[i].focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { pick(i); });
      t.addEventListener('keydown', function (e) {
        var k = e.key, n = tabs.length;
        if (k === 'ArrowRight' || k === 'ArrowDown') { e.preventDefault(); pick((i + 1) % n, true); }
        else if (k === 'ArrowLeft' || k === 'ArrowUp') { e.preventDefault(); pick((i + n - 1) % n, true); }
        else if (k === 'Home') { e.preventDefault(); pick(0, true); }
        else if (k === 'End') { e.preventDefault(); pick(n - 1, true); }
      });
    });
    pick(0);
  })();

  /* =====================================================================
     PrepEasy: one sample question
     ===================================================================== */
  var quiz = $('#quiz');
  if (quiz) (function () {
    var opts = all('.opts button', quiz), verdict = $('#verdict');
    opts.forEach(function (b) {
      b.addEventListener('click', function () {
        if (quiz.classList.contains('solved')) return;
        if (b.dataset.ok === '1') {
          b.classList.add('right'); quiz.classList.add('solved');
          verdict.textContent = 'Right. Synchronous speed is 120 \u00d7 frequency \u00f7 poles: 120 \u00d7 50 \u00f7 4 = 1,500 rpm.';
        } else {
          b.classList.add('wrong'); b.disabled = true;
          verdict.textContent = 'Not that one. Think about how frequency and the number of poles set the speed of the field.';
        }
      });
    });
  })();

  /* =====================================================================
     Lalitpur: the QR lock
     ===================================================================== */
  var unlock = $('#unlock');
  if (unlock) (function () {
    var bike = $('#bike'), st = $('#bike-status');
    unlock.addEventListener('click', function () {
      var open = !bike.classList.contains('open');
      bike.classList.toggle('open', open);
      unlock.setAttribute('aria-pressed', open ? 'true' : 'false');
      unlock.textContent = open ? 'Lock it again' : 'Scan to unlock';
      st.textContent = open ? 'Unlocked. The ride is yours until you park and lock it.' : 'Locked and parked for the next person.';
    });
  })();

  /* =====================================================================
     Contact: write the email for them
     ===================================================================== */
  var form = $('#ask');
  if (form) (function () {
    var err = $('#f-error');
    all('[data-topic]').forEach(function (a) {
      a.addEventListener('click', function () {
        var r = form.querySelector('input[name="topic"][value="' + a.dataset.topic + '"]');
        if (r) r.checked = true;
      });
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var topic = (form.querySelector('input[name="topic"]:checked') || {}).value || 'Something else';
      var F = form.elements, name = F['name'].value.trim(), reach = F['reach'].value.trim(), msg = F['message'].value.trim();
      if (!msg) { err.textContent = 'Write a line about what you need first, so we know who should reply.'; F['message'].setAttribute('aria-invalid', 'true'); F['message'].focus(); return; }
      var body = msg + '\n\n' + (name ? 'Name: ' + name + '\n' : '') + (reach ? 'Phone or email: ' + reach + '\n' : '');
      var url = 'mailto:contact.gnepal@gmail.com?subject=' + encodeURIComponent(topic + ', from gnepal.org') + '&body=' + encodeURIComponent(body);
      err.textContent = 'Opening your email app. If nothing happens, write to contact.gnepal@gmail.com.';
      window.location.href = url;
    });
    $('#gmail').addEventListener('click', function () {
      var topic = (form.querySelector('input[name="topic"]:checked') || {}).value || 'Something else';
      var F = form.elements, name = F['name'].value.trim(), reach = F['reach'].value.trim(), msg = F['message'].value.trim();
      if (!msg) { err.textContent = 'Write a line about what you need first, so we know who should reply.'; F['message'].setAttribute('aria-invalid', 'true'); F['message'].focus(); return; }
      var body = msg + '\n\n' + (name ? 'Name: ' + name + '\n' : '') + (reach ? 'Phone or email: ' + reach + '\n' : '');
      var url = 'https://mail.google.com/mail/?view=cm&fs=1&to=contact.gnepal%40gmail.com&su=' + encodeURIComponent(topic + ', from gnepal.org') + '&body=' + encodeURIComponent(body);
      err.textContent = '';
      window.open(url, '_blank', 'noopener');
    });
    form.elements['message'].addEventListener('input', function () { if (form.elements['message'].value.trim()) { err.textContent = ''; form.elements['message'].removeAttribute('aria-invalid'); } });
  })();
})();
