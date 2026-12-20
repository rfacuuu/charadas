/* CHARADAS AR — núcleo: estado, guardado, pantallas, setup, ranking */
window.G = window.G || {};
(function () {
  'use strict';
  var LS = 'charadasAR_v1';
  var DEF = { sesiones: [], usados: {}, ajustes: null };

  function load() {
    try {
      var raw = localStorage.getItem(LS);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          return { sesiones: Array.isArray(o.sesiones) ? o.sesiones : [], usados: o.usados || {}, ajustes: o.ajustes || null };
        }
      }
    } catch (e) { }
    return { sesiones: [], usados: {}, ajustes: null };
  }
  var DB = load();
  function save() { try { localStorage.setItem(LS, JSON.stringify(DB)); } catch (e) { } }

  var G = window.G;
  G.DB = DB; G.save = save;
  G.CATS = window.CATS || [];

  /* ---------- estado de partida ---------- */
  var A = DB.ajustes || {};
  var S = {
    cats: A.cats && A.cats.length ? A.cats.slice() : G.CATS.map(function (c) { return c.id; }),
    tiempo: A.tiempo || 60,
    dif: A.dif || 'mixta',
    modo: A.modo || 'individual',
    nombres: A.nombres ? A.nombres.slice() : [],
    inv: !!A.inv,
    turno: 0, session: [], totalRondas: 0
  };
  G.S = S;
  function persistAjustes() {
    DB.ajustes = { cats: S.cats.slice(), tiempo: S.tiempo, dif: S.dif, modo: S.modo, nombres: S.nombres.slice(), inv: S.inv };
    save();
  }
  G.persistAjustes = persistAjustes;

  /* ---------- navegación ---------- */
  var SCREENS = ['home', 'ayuda', 'setup', 'ready', 'game', 'roundend', 'results', 'ranking'];
  G.go = function (id) {
    SCREENS.forEach(function (s) {
      var el = document.getElementById('s-' + s);
      if (el) el.classList.toggle('active', s === id);
    });
    window.scrollTo(0, 0);
    if (id === 'ranking') G.renderRanking();
    if (id === 'setup') G.renderSetup();
  };
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-go]');
    if (b) { ev.preventDefault(); G.go(b.getAttribute('data-go')); }
  });

  /* ---------- setup ---------- */
  function el(tag, cls, txt) { var d = document.createElement(tag); if (cls) d.className = cls; if (txt != null) d.textContent = txt; return d; }

  G.renderSetup = function () {
    var cats = document.getElementById('cats');
    cats.innerHTML = '';
    G.CATS.forEach(function (c) {
      var b = el('button', 'chip' + (S.cats.indexOf(c.id) >= 0 ? ' on' : ''), c.emoji + ' ' + c.nombre);
      b.onclick = function () {
        var i = S.cats.indexOf(c.id);
        if (i >= 0) S.cats.splice(i, 1); else S.cats.push(c.id);
        b.classList.toggle('on');
        persistAjustes();
      };
      cats.appendChild(b);
    });

    var t = document.getElementById('tiempos'); t.innerHTML = '';
    [30, 60, 90, 120].forEach(function (v) {
      var b = el('button', 'chip' + (S.tiempo === v ? ' on' : ''), v + 's');
      b.onclick = function () { S.tiempo = v; persistAjustes(); G.renderSetup(); };
      t.appendChild(b);
    });

    var d = document.getElementById('dificultades'); d.innerHTML = '';
    [['facil', 'Fácil'], ['media', 'Media'], ['dificil', 'Difícil'], ['mixta', 'Mixta']].forEach(function (p) {
      var b = el('button', 'chip' + (S.dif === p[0] ? ' on' : ''), p[1]);
      b.onclick = function () { S.dif = p[0]; persistAjustes(); G.renderSetup(); };
      d.appendChild(b);
    });

    var m = document.getElementById('modos'); m.innerHTML = '';
    [['individual', 'Individual'], ['equipos', 'Equipos']].forEach(function (p) {
      var b = el('button', 'chip' + (S.modo === p[0] ? ' on' : ''), p[1]);
      b.onclick = function () { S.modo = p[0]; persistAjustes(); G.renderSetup(); };
      m.appendChild(b);
    });

    document.getElementById('nombres-title').textContent = S.modo === 'equipos' ? '5. Equipos' : '5. Jugadores';
    document.getElementById('new-name').placeholder = S.modo === 'equipos' ? 'Equipo' : 'Nombre';
    renderNames();
  };

  function renderNames() {
    var box = document.getElementById('names');
    box.innerHTML = '';
    if (!S.nombres.length) {
      box.appendChild(el('span', 'mini', S.modo === 'equipos' ? 'Agregá al menos dos equipos.' : 'Agregá los nombres, o pone el nombre al final de cada ronda.'));
      return;
    }
    S.nombres.forEach(function (n, i) {
      var p = el('span', 'name-pill', n);
      var x = el('button', null, '×');
      x.onclick = function () { S.nombres.splice(i, 1); persistAjustes(); renderNames(); };
      p.appendChild(x);
      box.appendChild(p);
    });
  }

  G.addName = function (raw) {
    var n = (raw || '').trim().slice(0, 16);
    if (!n) return false;
    if (S.nombres.some(function (x) { return x.toLowerCase() === n.toLowerCase(); })) return false;
    S.nombres.push(n); persistAjustes(); renderNames(); return true;
  };

  document.getElementById('add-name').onclick = function () {
    var inp = document.getElementById('new-name');
    if (G.addName(inp.value)) inp.value = '';
    inp.focus();
  };
  document.getElementById('new-name').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('add-name').click(); }
  });
  document.getElementById('cats-all').onclick = function () { S.cats = G.CATS.map(function (c) { return c.id; }); persistAjustes(); G.renderSetup(); };
  document.getElementById('cats-none').onclick = function () { S.cats = []; persistAjustes(); G.renderSetup(); };
  document.getElementById('cats-arg').onclick = function () {
    var keep = ['arg', 'tv', 'musica', 'fut', 'memes', 'comida', 'lunfardo', 'famosos', 'salta', 'gen2000', 'nostalgia', 'barrio', 'argento'];
    S.cats = G.CATS.map(function (c) { return c.id; }).filter(function (id) { return keep.indexOf(id) >= 0; });
    persistAjustes(); G.renderSetup();
  };
  document.getElementById('cats-pic').onclick = function () {
    S.cats = S.cats.filter(function (id) { return id !== 'picante'; });
    if (!S.cats.length) S.cats = ['arg'];
    persistAjustes(); G.renderSetup();
  };

  document.getElementById('to-ready').onclick = function () {
    if (!S.cats.length) { alert('Elegí al menos una categoría.'); return; }
    if (!S.nombres.length) {
      S.nombres = [S.modo === 'equipos' ? 'Equipo 1' : 'Jugador 1'];
      if (S.modo === 'equipos') S.nombres.push('Equipo 2');
      persistAjustes();
    }
    persistAjustes();
    S.turno = 0; S.session = [];
    G.go('ready');
  };

  /* ---------- ranking ---------- */
  function stats() {
    var map = {};
    DB.sesiones.forEach(function (s) {
      var ps = s.participantes || [];
      if (!ps.length) return;
      var max = Math.max.apply(null, ps.map(function (p) { return p.puntos; }));
      ps.forEach(function (p) {
        var k = p.nombre;
        if (!map[k]) map[k] = { nombre: k, partidas: 0, victorias: 0, total: 0, mejor: 0 };
        var m = map[k];
        m.partidas++; m.total += p.puntos;
        if (p.puntos > m.mejor) m.mejor = p.puntos;
        if (p.puntos === max && max > 0) m.victorias++;
      });
    });
    var arr = Object.keys(map).map(function (k) { return map[k]; });
    arr.forEach(function (m) { m.prom = m.partidas ? Math.round(m.total / m.partidas) : 0; });
    arr.sort(function (a, b) { return (b.victorias - a.victorias) || (b.total - a.total) || a.nombre.localeCompare(b.nombre); });
    return arr;
  }

  function fmtFecha(ts) {
    try {
      var d = new Date(ts);
      return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }
  G.fmtFecha = fmtFecha;

  G.renderRanking = function () {
    var arr = stats();
    var box = document.getElementById('rank-table');
    box.innerHTML = '';
    if (!arr.length) { box.appendChild(el('div', 'empty', 'Todavía no hay partidas guardadas.')); }
    arr.slice(0, 50).forEach(function (m, i) {
      var r = el('div', 'trow');
      r.appendChild(el('div', 'pos', String(i + 1)));
      var nm = el('div', 'nm');
      nm.appendChild(el('div', null, m.nombre));
      nm.appendChild(el('div', 'sub', m.partidas + ' partidas · ' + m.victorias + ' victorias · prom ' + m.prom + ' · mejor ' + m.mejor));
      r.appendChild(nm);
      r.appendChild(el('div', 'sc', m.total + ' pts'));
      box.appendChild(r);
    });

    var hist = document.getElementById('hist-list');
    hist.innerHTML = '';
    var ses = DB.sesiones.slice().sort(function (a, b) { return b.ts - a.ts; });
    if (!ses.length) hist.appendChild(el('div', 'empty', 'Sin rondas guardadas.'));
    ses.slice(0, 40).forEach(function (s) {
      var c = el('div', 'hcard');
      var h = el('div', 'hh');
      h.appendChild(el('span', null, fmtFecha(s.ts) + ' · ' + (s.modo === 'equipos' ? 'equipos' : 'individual') + ' · ' + (s.tiempo || 60) + 's'));
      h.appendChild(el('span', null, s.participantes.length + ' ronda(s)'));
      c.appendChild(h);
      var ps = el('div', 'hp');
      s.participantes.slice().sort(function (a, b) { return b.puntos - a.puntos; }).forEach(function (p) {
        var pill = el('span', 'hpill');
        pill.appendChild(document.createTextNode(p.nombre + ' '));
        var b = el('b', null, p.puntos + ' pts');
        pill.appendChild(b);
        ps.appendChild(pill);
      });
      c.appendChild(ps);
      hist.appendChild(c);
    });

    document.getElementById('datos-info').textContent = DB.sesiones.length + ' ronda(s) guardada(s) en este teléfono.';
  };

  Array.prototype.forEach.call(document.querySelectorAll('#rank-tabs .chip'), function (b) {
    b.onclick = function () {
      Array.prototype.forEach.call(document.querySelectorAll('#rank-tabs .chip'), function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      ['tabla', 'historial', 'datos'].forEach(function (t) {
        document.getElementById('rank-' + t).classList.toggle('hidden', t !== b.getAttribute('data-tab'));
      });
    };
  });

  /* ---------- export / import / reset ---------- */
  document.getElementById('btn-export').onclick = function () {
    var data = JSON.stringify({ app: 'charadas-ar', v: 1, exportado: new Date().toISOString(), sesiones: DB.sesiones, usados: DB.usados }, null, 2);
    var blob = new Blob([data], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    var d = new Date();
    a.href = url;
    a.download = 'charadas-ranking-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  };

  document.getElementById('file-import').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0];
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      try {
        var o = JSON.parse(rd.result);
        var inc = Array.isArray(o) ? o : (o.sesiones || []);
        if (!Array.isArray(inc)) throw new Error('formato');
        var ids = {};
        DB.sesiones.forEach(function (s) { ids[s.id] = 1; });
        var added = 0;
        inc.forEach(function (s) {
          if (s && s.participantes && !ids[s.id]) { s.id = s.id || ('imp' + Math.random().toString(36).slice(2)); DB.sesiones.push(s); ids[s.id] = 1; added++; }
        });
        if (o && o.usados) { Object.keys(o.usados).forEach(function (k) { DB.usados[k] = o.usados[k]; }); }
        save(); G.renderRanking();
        alert(added ? ('Importadas ' + added + ' ronda(s).') : 'No había rondas nuevas para importar.');
      } catch (err) { alert('Ese archivo no es un respaldo válido.'); }
      e.target.value = '';
    };
    rd.readAsText(f);
  });

  document.getElementById('btn-reset').onclick = function () {
    if (!confirm('¿Borrar todas las rondas y estadísticas de este teléfono? Exportá antes si querés guardarlas.')) return;
    DB.sesiones = []; DB.usados = {}; save(); G.renderRanking();
  };

  /* ---------- guardar sesión ---------- */
  G.guardarSesion = function () {
    var ps = S.session.filter(function (p) { return p && p.nombre; });
    if (!ps.length) return null;
    var ses = { id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ts: Date.now(), modo: S.modo, tiempo: S.tiempo, participantes: ps };
    DB.sesiones.push(ses); save();
    return ses;
  };

  G.renderResults = function () {
    var box = document.getElementById('res-table');
    box.innerHTML = '';
    var ps = S.session.slice().sort(function (a, b) { return b.puntos - a.puntos; });
    ps.forEach(function (p, i) {
      var r = el('div', 'trow');
      r.appendChild(el('div', 'pos', String(i + 1)));
      var nm = el('div', 'nm');
      nm.appendChild(el('div', null, p.nombre));
      nm.appendChild(el('div', 'sub', p.aciertos + ' aciertos · ' + p.pases + ' pases · racha ' + (p.racha || 0)));
      r.appendChild(nm);
      r.appendChild(el('div', 'sc', p.puntos + ' pts'));
      box.appendChild(r);
    });
    var note = document.getElementById('res-note');
    if (ps.length > 1 && ps[0].puntos === ps[1].puntos) note.textContent = 'Empate en el primer puesto 🤝 — quedó guardado igual.';
    else note.textContent = 'Guardado en el ranking de este teléfono.';
  };

  document.getElementById('btn-newgame').onclick = function () { S.session = []; S.turno = 0; G.go('setup'); };

  /* ---------- arranque ---------- */
  G.init = function () {
    G.renderSetup();
    G.renderRanking();
    G.go('home');
  };
})();
