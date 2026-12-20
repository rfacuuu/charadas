/* CHARADAS AR — motor de ronda: mazo, sensor, timer, sonido */
(function () {
  'use strict';
  var G = window.G, S = G.S;
  function q(id) { return document.getElementById(id); }
  var R = { cola: [], i: 0, score: 0, aciertos: 0, pases: 0, racha: 0, mejor: 0, tick: null, fin: 0, playing: false, paused: false, left: 0 };
  var usedIds = G.DB.usados || {};
  var orientOff = false;

  /* ---------- utilidades ---------- */
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function tiers(d) {
    if (d === 'facil') return ['f'];
    if (d === 'media') return ['f', 'm'];
    if (d === 'dificil') return ['m', 'd'];
    return ['f', 'm', 'd'];
  }
  function buildDeck(fresh) {
    var ts = tiers(S.dif), pool = [];
    G.CATS.forEach(function (c) {
      if (S.cats.indexOf(c.id) < 0) return;
      ts.forEach(function (t) {
        (c[t] || []).forEach(function (txt, idx) {
          var id = c.id + ':' + t + ':' + idx;
          if (usedIds[id]) return;
          pool.push({ t: txt, c: c.nombre, id: id });
        });
      });
    });
    if (pool.length < 15 && !fresh) {
      S.cats.forEach(function (cid) {
        Object.keys(usedIds).forEach(function (k) { if (k.indexOf(cid + ':') === 0) delete usedIds[k]; });
      });
      G.DB.usados = usedIds; G.save();
      return buildDeck(true);
    }
    return shuffle(pool);
  }
  function markUsed(id) { usedIds[id] = Date.now(); G.DB.usados = usedIds; G.save(); }

  /* ---------- sonido y vibración ---------- */
  var AC = null;
  function ac() {
    if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } }
    if (AC && AC.state === 'suspended') { try { AC.resume(); } catch (e) { } }
    return AC;
  }
  function tone(f, dur, delay, type, vol) {
    var c = ac(); if (!c) return;
    try {
      var t0 = c.currentTime + (delay || 0);
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(vol == null ? 0.25 : vol, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) { }
  }
  function vib(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { } }
  var lastOk = 0;
  function sOk() {
    var now = Date.now();
    if (now - lastOk < 90) return;
    lastOk = now;
    tone(784, 0.10, 0, 'triangle', 0.34);
    tone(1046, 0.10, 0.055, 'triangle', 0.30);
    tone(1568, 0.17, 0.11, 'sine', 0.26);
  }
  function sNo() {
    tone(233, 0.26, 0, 'sawtooth', 0.34);
    tone(110, 0.30, 0.02, 'square', 0.30);
    tone(175, 0.22, 0.10, 'sawtooth', 0.22);
  }
  function vibOk() { vib([55, 35, 80]); }
  function vibNo() { vib([220, 70, 220]); }
  function fx(kind) {
    var el = q('fx');
    if (!el) return;
    el.className = 'fx';
    void el.offsetWidth;
    el.className = 'fx ' + kind;
    if (kind === 'ok') {
      var c = document.querySelector('.hud-c');
      if (c) { c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); }
    } else {
      var card = q('card');
      if (card) { card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); }
    }
  }
  function sEnd() { tone(520, 0.12, 0, 'square', 0.2); tone(392, 0.14, 0.13, 'square', 0.2); tone(262, 0.3, 0.28, 'square', 0.2); }

  /* ---------- wake lock y orientación ---------- */
  var wl = null;
  function lockWake() {
    try {
      if ('wakeLock' in navigator && navigator.wakeLock.request) {
        navigator.wakeLock.request('screen').then(function (l) { wl = l; }).catch(function () { });
      }
    } catch (e) { }
  }
  function unlockWake() { try { if (wl && wl.release) wl.release(); } catch (e) { } wl = null; }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && R.playing && !R.paused) lockWake();
  });
  function lockLandscape() {
    try {
      var p = document.documentElement.requestFullscreen ? document.documentElement.requestFullscreen() : null;
      if (p && p.then) p.then(function () { try { screen.orientation.lock('landscape').catch(function () { }); } catch (e) { } }).catch(function () { });
      else if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () { });
    } catch (e) { }
  }

  /* ---------- sensor de inclinación ---------- */
  var T = { active: false, base: null, sign: 1, learn: false, armed: true, last: 0, samples: [], cal: false, mode: null, lastMotion: 0, got: false, lastDir: 0, over: 0, overDir: 0 };
  function meter(dir) {
    var dot = q('tilt-dot');
    if (dot) {
      var p = 50 + (Math.max(-45, Math.min(45, dir)) / 45) * 50;
      dot.style.left = p + '%';
    }
    var up = q('leg-up'), dn = q('leg-down');
    if (up && dn) {
      up.classList.toggle('on', dir > 12);
      dn.classList.toggle('on', dir < -12);
    }
  }
  function handleVec(x, z) {
    T.got = true;
    if (T.cal) {
      T.samples.push([x, z]);
      if (T.samples.length > 14) T.samples.shift();
      var sx = 0, sz = 0;
      T.samples.forEach(function (s) { sx += s[0]; sz += s[1]; });
      T.base = [sx / T.samples.length, sz / T.samples.length];
    }
    if (!T.base) return;
    var d = Math.atan2(z, x) - Math.atan2(T.base[1], T.base[0]);
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    var deg = d * 180 / Math.PI;
    var dir = (S.inv ? -1 : 1) * T.sign * deg;
    meter(dir);
    var now = Date.now();
    if (R.playing && !R.paused && T.active) {
      var mag = Math.abs(dir);
      if (mag > 30) {
        if (!T.over) { T.over = now; T.overDir = dir; }
        else if (T.overDir && dir * T.overDir < 0) { T.over = now; T.overDir = dir; }
      } else {
        T.over = 0;
        if (mag < 12) { T.armed = true; }
      }
      if (T.over && now - T.over >= 150 && T.armed && now - T.last > 800) {
        T.armed = false; T.over = 0; T.last = now; T.lastDir = dir;
        if (dir > 0) { doCorrect(); } else { doPass(); }
      }
    }
  }
  function onMotion(e) {
    var g = e.accelerationIncludingGravity;
    if (!g || g.x == null) return;
    var x = g.x, y = g.y, z = g.z;
    var m = Math.sqrt(x * x + y * y + z * z);
    if (m < 3) return;
    T.mode = 'motion'; T.lastMotion = Date.now();
    handleVec(x / m, z / m);
  }
  function onOrient(e) {
    if (e.gamma == null) return;
    if (T.mode === 'motion' && Date.now() - T.lastMotion < 2000) return;
    if (T.mode !== 'orient') { T.mode = 'orient'; T.base = null; calibrar(); }
    var g = e.gamma * Math.PI / 180;
    handleVec(Math.cos(g), Math.sin(g));
  }
  function setStatus(t) { var s = q('sensor-status'); if (s) s.textContent = t; }
  function updateSign() {
    if (!T.base) return;
    var x0 = T.base[0];
    if (Math.abs(x0) > 0.3) T.sign = x0 > 0 ? 1 : -1;
    setStatus('Arriba = ACERTÓ · Abajo = PASÓ');
  }
  function calibrar() {
    T.samples = []; T.cal = true; T.armed = true;
    if (T.calT) clearTimeout(T.calT);
    T.calT = setTimeout(function () { T.cal = false; updateSign(); }, 2200);
  }
  function activarSensor() {
    ac();
    if (typeof DeviceMotionEvent === 'undefined') { setStatus('Este navegador no tiene sensor. Se juega tocando.'); return; }
    var need = typeof DeviceMotionEvent.requestPermission === 'function';
    if (need) {
      DeviceMotionEvent.requestPermission().then(function (res) {
        if (res !== 'granted') { setStatus('Permiso rechazado. Se juega tocando la pantalla.'); return; }
        startSensor();
      }).catch(function () { setStatus('No se pudo pedir el permiso. Se juega tocando.'); });
    } else { startSensor(); }
  }
  function startSensor() {
    if (!T.active) {
      window.addEventListener('devicemotion', onMotion, true);
      window.addEventListener('deviceorientation', onOrient, true);
    }
    T.active = true;
    calibrar();
    setStatus('Sensor activo. Incliná el celular hacia arriba una vez.');
    setTimeout(function () {
      if (!T.got) setStatus('No llegan datos del sensor. Se juega tocando la pantalla.');
    }, 2500);
  }

  /* ---------- pantalla de juego ---------- */
  function flash(kind) {
    var f = q('flash');
    f.className = 'flash ' + kind;
    setTimeout(function () { f.className = 'flash'; }, 140);
  }

  function fitCard() {
    var card = q('card'), wrap = q('card-wrap');
    if (!card || !wrap) return;
    var availH = wrap.clientHeight - 6, availW = wrap.clientWidth - 12;
    if (availH <= 0) return;
    var fs = Math.min(availH * 0.92, availW * 0.22, 96);
    if (fs < 20) fs = 20;
    card.style.fontSize = fs + 'px';
    var n = 0;
    while ((card.scrollHeight > availH || card.scrollWidth > availW) && fs > 18 && n++ < 60) {
      fs -= 3;
      card.style.fontSize = fs + 'px';
    }
  }
  window.addEventListener('resize', function () { setTimeout(fitCard, 80); });
  window.addEventListener('orientationchange', function () { setTimeout(fitCard, 350); });

  function showCard() {
    if (R.i >= R.cola.length) { R.cola = R.cola.concat(buildDeck(true)); }
    var c = R.cola[R.i];
    if (!c) { endTurn(); return; }
    q('card').textContent = c.t;
    q('hud-player').textContent = (S.nombres[S.turno] || '') + ' · ' + c.c;
    fitCard();
  }
  function doCorrect() {
    if (!R.playing || R.paused) return;
    var c = R.cola[R.i]; if (c) markUsed(c.id);
    R.score++; R.aciertos++; R.racha++;
    if (R.racha > R.mejor) R.mejor = R.racha;
    q('hud-score').textContent = R.score;
    q('hud-streak').textContent = R.racha > 1 ? ('🔥 x' + R.racha) : '';
    fx('ok'); sOk(); vibOk();
    R.i++; showCard();
  }
  function doPass() {
    if (!R.playing || R.paused) return;
    var c = R.cola[R.i]; if (c) markUsed(c.id);
    R.pases++; R.racha = 0;
    q('hud-streak').textContent = '';
    fx('no'); sNo(); vibNo();
    R.i++; showCard();
  }

  function tick() {
    var left = Math.max(0, R.fin - Date.now());
    R.left = left;
    var el = q('hud-timer');
    el.textContent = String(Math.ceil(left / 1000));
    el.classList.toggle('low', left < 10000);
    if (left <= 0) endTurn();
  }
  function startTimer() {
    R.fin = Date.now() + S.tiempo * 1000;
    if (R.tick) clearInterval(R.tick);
    R.tick = setInterval(tick, 200);
    tick();
  }
  function countdown() {
    R.playing = false; R.paused = false;
    q('pause-overlay').classList.remove('show');
    q('hud-score').textContent = '0';
    q('hud-streak').textContent = '';
    q('hud-timer').textContent = String(S.tiempo);
    calibrar();
    var n = 3;
    q('card').textContent = String(n);
    tone(560, 0.08, 0, 'square', 0.2);
    var iv = setInterval(function () {
      n--;
      if (n > 0) { q('card').textContent = String(n); tone(560, 0.08, 0, 'square', 0.2); }
      else if (n === 0) { q('card').textContent = '¡DALE!'; tone(900, 0.14, 0, 'square', 0.25); }
      else { clearInterval(iv); R.playing = true; showCard(); startTimer(); }
    }, 750);
  }

  function startTurn() {
    ac();
    R.cola = buildDeck(); R.i = 0; R.score = 0; R.aciertos = 0; R.pases = 0; R.racha = 0; R.mejor = 0;
    G.go('game');
    lockWake(); lockLandscape();
    checkOrient();
    countdown();
  }

  function endTurn() {
    if (R.tick) { clearInterval(R.tick); R.tick = null; }
    R.playing = false; R.paused = false;
    unlockWake();
    q('pause-overlay').classList.remove('show');
    q('re-who').textContent = (S.nombres[S.turno] || 'Turno') + ' · ' + S.tiempo + 's';
    q('re-score').textContent = R.score + ' pts';
    q('re-detail').textContent = R.aciertos + ' aciertos · ' + R.pases + ' pases · mejor racha ' + R.mejor;
    q('re-name').value = S.nombres[S.turno] || '';
    q('btn-next').textContent = (S.turno >= S.nombres.length - 1) ? 'VER RESULTADOS' : 'SIGUIENTE TURNO';
    sEnd(); vib([120, 60, 120, 60, 220]);
    G.go('roundend');
  }

  function saveTurn() {
    var name = (q('re-name').value || '').trim().slice(0, 16) || ('Jugador ' + (S.turno + 1));
    S.session.push({ nombre: name, puntos: R.score, aciertos: R.aciertos, pases: R.pases, racha: R.mejor });
    if (!S.nombres[S.turno]) S.nombres[S.turno] = name;
    G.persistAjustes();
  }
  function finish() {
    G.guardarSesion();
    G.renderResults();
    G.go('results');
  }

  /* ---------- orientación ---------- */
  function checkOrient() {
    var portrait = window.matchMedia('(orientation:portrait)').matches;
    q('rotate-overlay').classList.toggle('show', portrait && R.playing && !orientOff);
  }
  window.addEventListener('orientationchange', function () { orientOff = false; setTimeout(checkOrient, 300); });
  try {
    var mq = window.matchMedia('(orientation:portrait)');
    if (mq.addEventListener) mq.addEventListener('change', checkOrient);
    else if (mq.addListener) mq.addListener(checkOrient);
  } catch (e) { }
  q('rotate-overlay').addEventListener('click', function () { orientOff = true; q('rotate-overlay').classList.remove('show'); });

  /* ---------- botones ---------- */
  q('btn-sensor').onclick = activarSensor;
  q('btn-calib').onclick = function () { calibrar(); setStatus('Calibrando... mantené el celular como lo vas a usar.'); };
  q('btn-invert').onclick = function () { S.inv = !S.inv; G.persistAjustes(); setStatus('Invertido: ' + (S.inv ? 'ahora abajo es ACERTÓ' : 'arriba es ACERTÓ')); };
  q('start-round').onclick = function () { ac(); startTurn(); };
  q('btn-pause').onclick = function (e) {
    e.stopPropagation();
    if (!R.playing) return;
    R.paused = true;
    if (R.tick) { clearInterval(R.tick); R.tick = null; }
    q('pause-overlay').classList.add('show');
  };
  q('btn-resume').onclick = function (e) {
    e.stopPropagation();
    if (!R.paused) return;
    R.paused = false;
    q('pause-overlay').classList.remove('show');
    R.fin = Date.now() + R.left;
    R.tick = setInterval(tick, 200);
  };
  q('btn-endturn').onclick = function (e) { e.stopPropagation(); q('pause-overlay').classList.remove('show'); endTurn(); };

  var lastZone = 0;
  function zoneTap(which) {
    var now = Date.now();
    if (now - lastZone < 200) return;
    lastZone = now;
    if (which === 'up') doCorrect(); else doPass();
  }
  ['zone-up', 'zone-down'].forEach(function (id) {
    var z = q(id);
    var which = id === 'zone-up' ? 'up' : 'down';
    if (window.PointerEvent) {
      z.addEventListener('pointerdown', function (e) { e.preventDefault(); zoneTap(which); });
    } else {
      z.addEventListener('touchstart', function (e) { e.preventDefault(); zoneTap(which); }, { passive: false });
      z.addEventListener('mousedown', function (e) { e.preventDefault(); zoneTap(which); });
    }
  });

  document.addEventListener('keydown', function (e) {
    if (!q('s-game').classList.contains('active')) return;
    if (e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); doCorrect(); }
    else if (e.key === 'ArrowDown' || e.key === 's') { e.preventDefault(); doPass(); }
    else if (e.key === ' ') { e.preventDefault(); R.paused ? q('btn-resume').click() : q('btn-pause').click(); }
  });

  q('btn-next').onclick = function () {
    saveTurn();
    S.turno++;
    if (S.turno >= S.nombres.length) { finish(); }
    else { G.go('ready'); }
  };
  q('btn-finish').onclick = function () { saveTurn(); finish(); };
  q('re-name').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); q('btn-next').click(); } });

  /* ---------- ready: mostrar de quién es el turno ---------- */
  var _go = G.go;
  G.go = function (id) {
    if (id === 'ready') {
      var nm = S.nombres[S.turno] || 'Jugador 1';
      q('ready-lead').textContent = 'Turno de ' + nm + '. Apoyá el celular en la frente, en horizontal.';
      checkOrient();
    }
    _go(id);
  };

  G.init();
})();
