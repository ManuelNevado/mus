// Mus entre colegas: red (anfitrión + 3 clientes por WebRTC/PeerJS) e interfaz.
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const qs = new URLSearchParams(location.search);
  const LOCAL = qs.has('local'); // modo prueba: varias pestañas del mismo navegador
  const PREFIX = 'musentrecolegas-v1-';
  const LN = Mus.LANCE_NAMES;

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { } }
  };
  const SKEY = LOCAL ? 'mus.session.' + (qs.get('local') || '0') : 'mus.session';
  let pid = store.get(SKEY + '.pid', null);
  if (!pid) { pid = Math.random().toString(36).slice(2, 12); store.set(SKEY + '.pid', pid); }

  let role = null, code = null, net = null;
  let S = null;            // estado completo (solo anfitrión)
  let V = null, mySeat = null; // vista recibida
  const seatCid = [null, null, null, null];
  let selected = new Set(), betAmt = 2, ordagoArm = false, leaveArm = false, lastTurnMine = false;

  // ---------- Utilidades de interfaz ----------
  let toastT;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 2600); }
  function banner(msg) { const b = $('#banner'); if (msg) { b.textContent = msg; b.classList.remove('hidden'); } else b.classList.add('hidden'); }
  function show(id) { for (const s of ['home', 'lobby', 'game']) $('#' + s).classList.toggle('hidden', s !== id); }
  let wake = null;
  async function keepAwake() { try { if (navigator.wakeLock && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (e) { } }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && role) keepAwake(); });

  // ---------- Dibujo de cartas ----------
  const SUIT_COL = { o: 'var(--oros)', c: 'var(--copas)', e: 'var(--espadas)', b: 'var(--bastos)' };
  function suitShape(s) {
    if (s === 'o') return '<circle cx="10" cy="10" r="8.5" fill="#e8b400" stroke="#8a6400" stroke-width="1.2"/><circle cx="10" cy="10" r="5" fill="none" stroke="#8a6400" stroke-width="1.2"/><circle cx="10" cy="10" r="1.6" fill="#8a6400"/>';
    if (s === 'c') return '<path d="M3.5 3h13c0 5.5-2.6 8.6-6.5 9.2C6.1 11.6 3.5 8.5 3.5 3z" fill="#c62828"/><rect x="8.8" y="12" width="2.4" height="4" fill="#c62828"/><ellipse cx="10" cy="17.2" rx="4.6" ry="1.8" fill="#c62828"/><path d="M5.5 5h9" stroke="#ffd36b" stroke-width="1.2"/>';
    if (s === 'e') return '<path d="M10 .5l2 3.5v10H8V4z" fill="#1f5fa8"/><rect x="4.5" y="13.6" width="11" height="2.2" rx="1" fill="#e0b23a"/><rect x="9" y="15.6" width="2" height="3" fill="#7a4a1a"/><circle cx="10" cy="19.2" r="1.1" fill="#e0b23a"/>';
    return '<path d="M8.2 19.5L6.6 6.5C6.4 2.6 8 .6 10 .6s3.6 2 3.4 5.9l-1.6 13z" fill="#2e7d32"/><circle cx="8" cy="7" r="1.2" fill="#1b5e20"/><circle cx="12" cy="10.5" r="1.2" fill="#1b5e20"/><circle cx="8.6" cy="14" r="1.1" fill="#1b5e20"/>';
  }
  const FIG = { 10: 'SOTA', 11: 'CABALLO', 12: 'REY' };
  function cardSVG(id) {
    if (id === 'x') return '<svg viewBox="0 0 60 90" aria-hidden="true"><rect x="1" y="1" width="58" height="88" rx="6" fill="#7a1f2b" stroke="#fffdf6" stroke-width="2"/><rect x="6" y="6" width="48" height="78" rx="3" fill="none" stroke="#e0b23a" stroke-width="1.2"/><path d="M30 18l12 27-12 27-12-27z" fill="none" stroke="#e0b23a" stroke-width="1.4"/><circle cx="30" cy="45" r="5" fill="#e0b23a"/></svg>';
    const s = id[0], r = parseInt(id.slice(1), 10), col = SUIT_COL[s];
    const fig = r >= 10;
    const label = { o: 'oros', c: 'copas', e: 'espadas', b: 'bastos' }[s];
    return '<svg viewBox="0 0 60 90" role="img" aria-label="' + (FIG[r] ? FIG[r].toLowerCase() : r) + ' de ' + label + '">' +
      '<rect x="1" y="1" width="58" height="88" rx="6" fill="#fffdf6" stroke="#c9c2ad" stroke-width="1.5"/>' +
      '<text x="5" y="17" font-family="Alegreya,Georgia,serif" font-weight="800" font-size="16" fill="' + col + '">' + r + '</text>' +
      '<text x="55" y="84" font-family="Alegreya,Georgia,serif" font-weight="800" font-size="16" fill="' + col + '" text-anchor="end">' + r + '</text>' +
      (fig
        ? '<g transform="translate(17 18) scale(1.3)">' + suitShape(s) + '</g><rect x="11" y="49" width="38" height="16" rx="3" fill="' + col + '"/><text x="30" y="61" text-anchor="middle" font-family="Alegreya Sans,system-ui,sans-serif" font-weight="700" font-size="9" fill="#fff"' + (r === 11 ? ' textLength="33" lengthAdjust="spacingAndGlyphs"' : '') + '>' + FIG[r] + '</text>'
        : '<g transform="translate(13 28) scale(1.7)">' + suitShape(s) + '</g>') +
      '</svg>';
  }
  // Abanico de portada
  $('#fan').innerHTML = ['o1', 'c12', 'e3', 'b7'].map((c, i) => cardSVG(c).replace('<svg', '<svg style="transform:translateX(-50%) rotate(' + ((i - 1.5) * 14) + 'deg)"')).join('');

  // ---------- Transporte ----------
  // Interfaz común: host -> {send(cid,msg), sendAll}, cliente -> {send(msg)}
  function hostTransport(code, h) {
    if (LOCAL) {
      const bc = new BroadcastChannel('mus-' + code);
      bc.onmessage = e => { const m = e.data; if (m.to !== 'host') return; h.msg(m.from, m.msg); };
      setTimeout(() => h.status('ok'), 50);
      return { send(cid, msg) { bc.postMessage({ to: cid, from: 'host', msg }); }, close() { bc.close(); }, drop() { } };
    }
    let peer, dead = false, conns = new Map(), retryT;
    function start() {
      peer = new Peer(PREFIX + code.toLowerCase(), { debug: 0 });
      peer.on('open', () => h.status('ok'));
      peer.on('connection', c => {
        c.on('open', () => { conns.set(c.peer, c); });
        c.on('data', d => { if (!conns.has(c.peer)) conns.set(c.peer, c); h.msg(c.peer, d); });
        c.on('close', () => { if (conns.get(c.peer) === c) { conns.delete(c.peer); h.close(c.peer); } });
        c.on('error', () => { });
      });
      peer.on('disconnected', () => { if (dead) return; h.status('reconnecting'); setTimeout(() => { try { if (!peer.destroyed) peer.reconnect(); } catch (e) { } }, 1500); });
      peer.on('error', e => {
        if (dead) return;
        if (e.type === 'unavailable-id') { h.status('taken'); retry(4000); }
        else if (e.type === 'peer-unavailable') { }
        else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) { h.status('reconnecting'); retry(3000); }
        else if (e.type === 'browser-incompatible') h.status('incompatible');
      });
    }
    function retry(ms) { clearTimeout(retryT); retryT = setTimeout(() => { if (dead) return; try { peer.destroy(); } catch (e) { } start(); }, ms); }
    start();
    return {
      send(cid, msg) { const c = conns.get(cid); if (c && c.open) try { c.send(msg); } catch (e) { } },
      drop(cid) { const c = conns.get(cid); if (c) { conns.delete(cid); try { c.close(); } catch (e) { } } },
      close() { dead = true; clearTimeout(retryT); try { peer.destroy(); } catch (e) { } }
    };
  }

  function clientTransport(code, h) {
    if (LOCAL) {
      const me = 'c' + Math.random().toString(36).slice(2, 8);
      const bc = new BroadcastChannel('mus-' + code);
      bc.onmessage = e => { const m = e.data; if (m.to === me) h.msg(m.msg); };
      setTimeout(() => h.open(), 50);
      const pi = setInterval(() => bc.postMessage({ to: 'host', from: me, msg: { type: 'ping' } }), 4000);
      return { send(msg) { bc.postMessage({ to: 'host', from: me, msg }); return true; }, close() { clearInterval(pi); bc.close(); } };
    }
    let peer, conn = null, dead = false, lastRx = 0, openT, hb, retryT;
    function connect() {
      if (dead || !peer || peer.destroyed) return;
      if (peer.disconnected) { try { peer.reconnect(); } catch (e) { } return; }
      try { if (conn) conn.close(); } catch (e) { }
      const c = conn = peer.connect(PREFIX + code.toLowerCase(), { reliable: true });
      clearTimeout(openT);
      openT = setTimeout(() => { if (conn === c && !c.open) { h.status('nohost'); connect(); } }, 9000);
      c.on('open', () => { if (conn !== c) return; clearTimeout(openT); lastRx = Date.now(); h.open(); });
      c.on('data', d => { if (conn !== c) return; lastRx = Date.now(); if (d && d.type === 'pong') return; h.msg(d); });
      c.on('close', () => { if (conn !== c || dead) return; h.status('lost'); clearTimeout(retryT); retryT = setTimeout(connect, 1500); });
      c.on('error', () => { });
    }
    function start() {
      peer = new Peer({ debug: 0 });
      peer.on('open', () => connect());
      peer.on('disconnected', () => { if (!dead) setTimeout(() => { try { if (!peer.destroyed) peer.reconnect(); } catch (e) { } }, 1500); });
      peer.on('error', e => {
        if (dead) return;
        if (e.type === 'peer-unavailable') { h.status('nohost'); clearTimeout(retryT); retryT = setTimeout(connect, 3000); }
        else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) { h.status('lost'); setTimeout(() => { if (dead) return; try { peer.destroy(); } catch (x) { } start(); }, 3000); }
        else if (e.type === 'browser-incompatible') h.status('incompatible');
      });
    }
    start();
    hb = setInterval(() => {
      if (!conn || !conn.open) return;
      try { conn.send({ type: 'ping' }); } catch (e) { }
      if (Date.now() - lastRx > 14000) { h.status('lost'); connect(); }
    }, 4000);
    return { send(msg) { if (conn && conn.open) try { conn.send(msg); return true; } catch (e) { } return false; }, close() { dead = true; clearInterval(hb); clearTimeout(retryT); clearTimeout(openT); try { peer.destroy(); } catch (e) { } } };
  }

  // ---------- Anfitrión ----------
  function newCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let s = ''; for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
  function hostSave() { store.set('mus.host.' + code, S); }

  function startHost(c, saved, name) {
    role = 'host'; code = c;
    S = saved || Mus.newState({ ocho: true, target: 40 });
    if (!saved) S.players[0] = { name, pid, connected: true };
    seatCid.fill(null);
    S.players.forEach((p, i) => { if (p) { p.connected = p.pid === pid; if (p.pid === pid) seatCid[i] = 'local'; } });
    if (!seatCid.includes('local')) { const free = S.players.findIndex(p => !p); if (free >= 0) { S.players[free] = { name, pid, connected: true }; seatCid[free] = 'local'; } }
    store.set(SKEY, { role: 'host', code, name });
    net = hostTransport(code, {
      status: st => {
        if (st === 'ok') banner(null);
        else if (st === 'taken') banner('Recuperando la sala ' + code + '…');
        else if (st === 'reconnecting') banner('Sin conexión con el servidor, reintentando…');
        else if (st === 'incompatible') banner('Este navegador no permite jugar. Usa Chrome.');
        netLine(st);
      },
      msg: onHostMsg,
      close: cid => { const s = seatCid.indexOf(cid); if (s >= 0) { seatCid[s] = null; if (S.players[s]) S.players[s].connected = false; broadcast(); } }
    });
    lastSeen.clear();
    broadcast();
    keepAwake();
  }
  const lastSeen = new Map();
  setInterval(() => { // clientes que dejan de responder
    if (role !== 'host') return;
    const now = Date.now(); let ch = false;
    seatCid.forEach((cid, s) => { if (cid && cid !== 'local' && now - (lastSeen.get(cid) || now) > 16000) { net.drop(cid); seatCid[s] = null; if (S.players[s]) S.players[s].connected = false; ch = true; } });
    if (ch) broadcast();
  }, 4000);

  function onHostMsg(cid, m) {
    if (!m || typeof m !== 'object') return;
    lastSeen.set(cid, Date.now());
    if (m.type === 'ping') { net.send(cid, { type: 'pong' }); return; }
    if (m.type === 'hello') {
      const name = String(m.name || '').trim().slice(0, 14) || 'Jugador';
      const mpid = String(m.pid || '').slice(0, 20);
      let seat = S.players.findIndex(p => p && p.pid === mpid);
      if (seat < 0 && S.phase === 'lobby') seat = S.players.findIndex(p => !p);
      if (seat < 0) seat = S.players.findIndex(p => p && !p.connected && p.name.toLowerCase() === name.toLowerCase());
      if (seat < 0) {
        const off = S.players.filter(p => p && !p.connected).map(p => p.name);
        net.send(cid, { type: 'reject', reason: off.length ? 'La partida ya ha empezado. Entra con el nombre del jugador desconectado: ' + off.join(', ') + '.' : 'La sala está llena.' });
        return;
      }
      const old = seatCid[seat];
      if (old === 'local') { net.send(cid, { type: 'reject', reason: 'Ese jugador es el anfitrión.' }); return; }
      if (old && old !== cid) net.drop(old);
      seatCid[seat] = cid;
      S.players[seat] = { name: S.phase === 'lobby' ? name : S.players[seat].name, pid: mpid, connected: true };
      broadcast();
      return;
    }
    const seat = seatCid.indexOf(cid);
    if (seat < 0) return;
    if (m.type === 'act') hostAct(seat, m.a, cid);
  }

  function hostAct(seat, a, cid) {
    let err;
    try { err = Mus.apply(S, seat, a); } catch (e) { err = 'Error: ' + e.message; }
    if (err) { if (cid === 'local' || !cid) toast(err); else net.send(cid, { type: 'err', msg: err }); return; }
    broadcast();
  }

  function broadcast() {
    if (role !== 'host') return;
    hostSave();
    for (let s = 0; s < 4; s++) {
      const cid = seatCid[s];
      if (!cid) continue;
      const msg = { type: 'state', seat: s, code, view: Mus.viewFor(S, s) };
      if (cid === 'local') setTimeout(() => onState(msg), 0); else net.send(cid, msg);
    }
  }

  // Acciones del anfitrión en la sala de espera
  function hostLobby(op, arg) {
    if (role !== 'host' || S.phase !== 'lobby') return;
    if (op === 'swap') {
      const i = arg, j = (arg + 1) % 4;
      [S.players[i], S.players[j]] = [S.players[j], S.players[i]];
      [seatCid[i], seatCid[j]] = [seatCid[j], seatCid[i]];
    } else if (op === 'kick') {
      const cid = seatCid[arg]; if (cid === 'local') return;
      if (cid) net.drop(cid);
      S.players[arg] = null; seatCid[arg] = null;
    } else if (op === 'ocho') S.cfg.ocho = !!arg;
    else if (op === 'target') S.cfg.target = arg;
    else if (op === 'start') {
      if (S.players.some(p => !p)) return toast('Faltan jugadores');
      S.dealer = Math.floor(Math.random() * 4);
      Mus.startHand(S);
    }
    broadcast();
  }

  // ---------- Cliente ----------
  function startClient(c, name) {
    role = 'client'; code = c;
    store.set(SKEY, { role: 'client', code, name });
    netLine('connecting');
    banner('Conectando con la sala ' + code + '…');
    net = clientTransport(code, {
      open: () => { banner(null); net.send({ type: 'hello', name, pid }); },
      msg: m => {
        if (!m) return;
        if (m.type === 'state') onState(m);
        else if (m.type === 'err') toast(m.msg);
        else if (m.type === 'reject') { toast(m.reason); $('#homeErr').textContent = m.reason; leave(true); }
      },
      status: st => {
        if (st === 'nohost') banner('No encuentro la sala ' + code + '. ¿Está el anfitrión con la app abierta?');
        else if (st === 'lost') banner('Conexión perdida, reconectando…');
        else if (st === 'incompatible') banner('Este navegador no permite jugar. Usa Chrome.');
      }
    });
    if (!V) { show('lobby'); renderLobbyShell(); }
    keepAwake();
  }

  function send(a) {
    if (role === 'host') hostAct(mySeat, a, 'local');
    else if (!net || !net.send({ type: 'act', a })) toast('Sin conexión, espera un momento');
  }

  function onState(m) {
    V = m.view; mySeat = m.seat; code = m.code || code;
    if (V.phase === 'lobby') { show('lobby'); renderLobby(); }
    else { show('game'); renderGame(); }
  }

  function leave(silent) {
    if (net) net.close();
    net = null; role = null; V = null; S = null; mySeat = null;
    store.del(SKEY);
    banner(null);
    show('home'); refreshResume();
    if (!silent) toast('Has salido de la sala');
  }

  // ---------- Sala de espera ----------
  function netLine(st) {
    const t = { ok: 'Sala abierta. Que entren los demás.', connecting: 'Conectando…', taken: 'Recuperando la sala…', reconnecting: 'Reconectando con el servidor…' }[st];
    if (t) $('#netState').textContent = t;
  }
  function renderLobbyShell() { $('#lobbyCode').textContent = code; }
  function renderLobby() {
    renderLobbyShell();
    const isHost = role === 'host';
    $('#seats').innerHTML = [0, 1, 2, 3].map(i => {
      const p = V.players[i];
      return '<div class="seatc t' + (i % 2) + '"><span class="tag">Asiento ' + (i + 1) + (i === mySeat ? ' · tú' : '') + '</span>' +
        '<b>' + (p ? esc(p.name) : '<span class="small">Libre</span>') + (p && !p.connected ? ' <span class="bd off">sin conexión</span>' : '') + '</b>' +
        (isHost ? '<div class="row"><button class="ghost" data-swap="' + i + '" aria-label="Cambiar con el siguiente asiento">Mover</button>' +
          (p && i !== mySeat ? '<button class="ghost" data-kick="' + i + '">Quitar</button>' : '') + '</div>' : '') + '</div>';
    }).join('');
    $('#hostCfg').classList.toggle('hidden', !isHost);
    $('#waitMsg').classList.toggle('hidden', isHost);
    if (isHost) {
      $('#netState').textContent = $('#netState').textContent || 'Sala abierta.';
      const n = V.players.filter(Boolean).length;
      const sb = $('#startBtn'); sb.disabled = n < 4; sb.textContent = n < 4 ? 'Empezar (faltan ' + (4 - n) + ')' : 'Empezar partida';
      document.querySelectorAll('#segOcho button').forEach(b => b.classList.toggle('on', (b.dataset.v === '1') === !!V.cfg.ocho));
      document.querySelectorAll('#segTarget button').forEach(b => b.classList.toggle('on', Number(b.dataset.v) === V.cfg.target));
    } else {
      $('#netState').textContent = 'Conectado. ' + (V.cfg.ocho ? '8 reyes' : '4 reyes') + ', a ' + V.cfg.target + '.';
    }
  }

  // ---------- Mesa ----------
  const rel = k => (mySeat + k) % 4; // 1 derecha, 2 compañero, 3 izquierda
  const nm = s => (V.players[s] && V.players[s].name) || ('Jugador ' + (s + 1));
  const myTeam = () => mySeat % 2;

  function sortHand(h) { return h.slice().sort((a, b) => (b === 'x') - (a === 'x') || Mus.eff(b, V.cfg.ocho) - Mus.eff(a, V.cfg.ocho) || a.localeCompare(b)); }

  function seatHTML(s) {
    const p = V.players[s];
    const reveal = V.phase === 'conteo' || V.phase === 'gameover';
    const said = V.said[s] || '';
    const hot = /Órdago|Envido|más/.test(said) ? ' hot' : /No quiero|No tengo/.test(said) ? '' : '';
    const badges = (s === V.mano ? '<span class="bd mano">Mano</span>' : '') + (s === V.dealer ? '<span class="bd">Reparte</span>' : '') + (p && !p.connected ? '<span class="bd off">Sin conexión</span>' : '') +
      (V.phase === 'discard' ? (V.discards[s] != null ? '<span class="bd">Listo</span>' : '<span class="bd">Descartando</span>') : '');
    const cards = reveal ? sortHand(V.hands[s]) : V.hands[s];
    return '<div class="said' + hot + '">' + esc(said) + '</div><div class="minis' + (reveal ? ' rev' : '') + '">' + cards.map(cardSVG).join('') + '</div>' +
      '<div class="nm' + (s % 2 === myTeam() ? ' mate' : '') + '">' + esc(nm(s)) + '</div><div class="badges">' + badges + '</div>';
  }

  function lanceChips() {
    const ls = V.lances.length ? V.lances : ['grande', 'chica', 'pares', null];
    return ls.map((l, i) => {
      const name = l ? LN[l] : 'Juego';
      const r = l && V.results[l];
      let sub = '';
      if (r) sub = r.status === 'paso' ? 'en paso' : r.status === 'querido' ? 'querido ' + r.stake : r.status === 'rechazado' ? 'no quiso' : 'sin envite';
      const cur = V.phase === 'lance' && V.bet && V.bet.lance === l;
      return '<span class="ln' + (cur ? ' cur' : r ? ' done' : '') + '">' + name + (sub ? '<small>' + sub + '</small>' : '') + '</span>';
    }).join('');
  }

  function centerHTML() {
    let ph = '', line = '';
    if (V.phase === 'mus') { ph = V.musRound ? 'Mus · ronda ' + (V.musRound + 1) : '¿Mus?'; line = 'Habla ' + esc(nm(V.turn)); }
    else if (V.phase === 'discard') { ph = 'Descartes'; line = V.discards.filter(d => d != null).length + ' de 4 listos'; }
    else if (V.phase === 'lance' && V.bet) {
      const b = V.bet; ph = LN[b.lance];
      if (b.open) line = 'Habla ' + esc(nm(V.turn));
      else {
        const ours = b.bettorTeam === myTeam();
        line = (ours ? 'Envite nuestro' : 'Envite de ellos') + ': <b>' + (b.total === 'ordago' ? '¡ÓRDAGO!' : b.total) + '</b>' + (b.total === 'ordago' ? '' : ' <span class="deck">(no quiero: ' + b.prev + ')</span>');
      }
    }
    else if (V.phase === 'conteo') { ph = 'Conteo'; line = 'Se enseñan las cartas'; }
    else if (V.phase === 'gameover') { ph = 'Fin de partida'; }
    return '<div class="lances">' + lanceChips() + '</div><div class="phase">' + ph + '</div><div class="betl">' + line + '</div><div class="deck">Mazo: ' + V.deck + ' · Descartes: ' + V.pile + '</div>';
  }

  function renderGame() {
    const us = myTeam(), them = 1 - us;
    $('#pUs').textContent = V.score[us]; $('#pThem').textContent = V.score[them];
    $('#gUs').textContent = V.games[us] ? V.games[us] + (V.games[us] === 1 ? ' vaca' : ' vacas') : '';
    $('#gThem').textContent = V.games[them] ? V.games[them] + (V.games[them] === 1 ? ' vaca' : ' vacas') : '';
    const right = rel(1), top = rel(2), left = rel(3);
    $('#sTop').innerHTML = seatHTML(top); $('#sRight').innerHTML = seatHTML(right); $('#sLeft').innerHTML = seatHTML(left);
    $('#sTop').className = 'seat' + (V.turn === top ? ' turn' : '');
    $('#sRight').className = 'seat' + (V.turn === right ? ' turn' : '');
    $('#sLeft').className = 'seat' + (V.turn === left ? ' turn' : '');
    $('#center').innerHTML = centerHTML();

    // Mis cartas
    const myHand = V.hands[mySeat];
    const picking = V.phase === 'discard' && V.discards[mySeat] == null;
    selected = new Set([...selected].filter(c => myHand.includes(c)));
    if (!picking) selected.clear();
    const hand = $('#hand');
    hand.className = 'hand' + (picking ? ' pick' : '');
    hand.innerHTML = sortHand(myHand).map(c => '<div class="c' + (selected.has(c) ? ' sel' : '') + '" data-card="' + c + '"' + (picking ? ' role="button" tabindex="0" aria-pressed="' + selected.has(c) + '"' : '') + '>' + cardSVG(c) + '</div>').join('');
    const mineTurn = V.turn === mySeat;
    $('#myName').textContent = nm(mySeat) + (mySeat === V.mano ? ' · Mano' : '') + (mySeat === V.dealer ? ' · Reparte' : '') + (mineTurn ? ' · te toca' : '');
    $('#myName').className = 'myname' + (mineTurn ? ' turn' : '');
    const ms = V.said[mySeat] || ''; $('#mySaid').textContent = ms; $('#mySaid').className = 'said' + (/Órdago|Envido|más/.test(ms) ? ' hot' : '');
    const d = Mus.describeHand(myHand, V.cfg.ocho);
    $('#info').innerHTML = '<span>' + esc(d.pares) + '</span><span>' + esc(d.juego) + '</span>';

    if (mineTurn && !lastTurnMine) { try { navigator.vibrate && navigator.vibrate(60); } catch (e) { } }
    lastTurnMine = mineTurn;
    if (!mineTurn) ordagoArm = false;
    renderActs(picking, mineTurn);
    $('#log').innerHTML = V.log.slice(-25).map(l => '<li>' + esc(l) + '</li>').join('');
    const ol = $('#log'); ol.scrollTop = ol.scrollHeight;
  }

  function amtRow() {
    return '<div class="amts">' + [2, 3, 4, 5, 10].map(n => '<button data-amt="' + n + '" class="' + (n === betAmt ? 'on' : '') + '">' + n + '</button>').join('') + '</div>';
  }

  function renderActs(picking, mineTurn) {
    const A = $('#acts');
    let h = '';
    if (V.phase === 'mus') {
      h = mineTurn ? '<div class="row"><button class="gold" data-a="mus">Mus</button><button class="wine" data-a="nomus">No hay mus</button></div>'
        : '<div class="wait">Esperando a ' + esc(nm(V.turn)) + '…</div>';
    } else if (V.phase === 'discard') {
      h = picking ? '<div class="wait" style="padding:2px">Toca las cartas que quieres tirar</div><div class="row"><button class="gold" data-a="discard"' + (selected.size ? '' : ' disabled') + '>Descartar ' + (selected.size || '') + '</button></div>'
        : '<div class="wait">Esperando descartes de los demás…</div>';
    } else if (V.phase === 'lance' && V.bet) {
      const b = V.bet;
      if (!mineTurn) h = '<div class="wait">Esperando a ' + esc(nm(V.turn)) + '…</div>';
      else if (b.open) {
        h = amtRow() + '<div class="row"><button class="ghost" data-a="paso">Paso</button><button class="gold" data-a="envido">' + (betAmt === 2 ? 'Envido' : 'Envido ' + betAmt) + '</button></div>' +
          '<div class="row"><button class="wine" data-a="ordago">' + (ordagoArm ? '¿Seguro? ¡Órdago!' : 'Órdago') + '</button></div>';
      } else {
        const isO = b.total === 'ordago';
        h = '<div class="row"><button class="gold" data-a="quiero">' + (isO ? 'Quiero el órdago' : 'Quiero') + '</button><button class="ghost" data-a="noquiero">No quiero</button></div>' +
          (isO ? '' : amtRow() + '<div class="row"><button data-a="envido">' + betAmt + ' más</button><button class="wine" data-a="ordago">' + (ordagoArm ? '¿Seguro? ¡Órdago!' : 'Órdago') + '</button></div>');
      }
    } else if (V.phase === 'conteo' || V.phase === 'gameover') {
      const rows = (V.conteo || []).map(r => {
        const who = r.team == null ? '' : (r.team === myTeam() ? 'Nosotros' : 'Ellos');
        return '<tr><td><b>' + LN[r.lance] + '</b>' + (r.winner != null ? ' · ' + esc(nm(r.winner)) : '') + '<br><span class="small">' + esc(r.text) + '</span></td><td>' + (r.pts ? who + ' +' + r.pts : who ? who : '—') + '</td></tr>';
      }).join('');
      const nq = Object.entries(V.results).filter(([, r]) => r.status === 'rechazado').map(([l, r]) => LN[l] + ': ' + (r.to === myTeam() ? 'Nosotros' : 'Ellos') + ' +' + r.pts + ' (no quiso)');
      h = '<div class="conteo">' + (V.phase === 'gameover' && V.winner ? '<div class="win">' + (V.winner.team === myTeam() ? '¡Ganamos!' : 'Ganan ellos') + '</div><div class="small" style="text-align:center">' + esc(V.winner.why) + '</div>' : '') +
        (nq.length ? '<div class="small">' + nq.map(esc).join(' · ') + '</div>' : '') + (rows ? '<table>' + rows + '</table>' : '') + '</div>' +
        '<div class="row"><button class="gold" data-a="' + (V.phase === 'gameover' ? 'newgame' : 'next') + '">' + (V.phase === 'gameover' ? 'Nueva partida' : 'Siguiente mano') + '</button></div>';
    }
    A.innerHTML = h;
  }

  // ---------- Eventos ----------
  $('#nameIn').value = store.get('mus.name', '');
  const hashCode = (location.hash || '').replace('#', '').toUpperCase();
  if (/^[A-Z]{4}$/.test(hashCode)) $('#codeIn').value = hashCode;
  function getName() {
    const n = $('#nameIn').value.trim().slice(0, 14);
    if (!n) { $('#homeErr').textContent = 'Pon tu nombre primero.'; $('#nameIn').focus(); return null; }
    store.set('mus.name', n); $('#homeErr').textContent = ''; return n;
  }
  $('#createBtn').addEventListener('click', () => {
    const n = getName(); if (!n) return;
    if (typeof Peer === 'undefined' && !LOCAL) { $('#homeErr').textContent = 'No se pudo cargar la conexión. Revisa internet y recarga.'; return; }
    const c = newCode(); show('lobby'); V = null; $('#netState').textContent = 'Abriendo sala…';
    startHost(c, null, n);
  });
  $('#joinBtn').addEventListener('click', () => {
    const n = getName(); if (!n) return;
    const c = $('#codeIn').value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(c)) { $('#homeErr').textContent = 'El código tiene 4 letras.'; return; }
    if (typeof Peer === 'undefined' && !LOCAL) { $('#homeErr').textContent = 'No se pudo cargar la conexión. Revisa internet y recarga.'; return; }
    V = null; startClient(c, n);
  });
  $('#codeIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('#joinBtn').click(); });
  function refreshResume() {
    const sess = store.get(SKEY, null), b = $('#resumeBtn');
    if (sess && sess.code) { b.textContent = 'Volver a la sala ' + sess.code + (sess.role === 'host' ? ' (anfitrión)' : ''); b.classList.remove('hidden'); }
    else b.classList.add('hidden');
  }
  $('#resumeBtn').addEventListener('click', () => {
    const sess = store.get(SKEY, null); if (!sess) return;
    V = null; show('lobby'); $('#lobbyCode').textContent = sess.code;
    if (sess.role === 'host') startHost(sess.code, store.get('mus.host.' + sess.code, null), sess.name);
    else startClient(sess.code, sess.name);
  });
  refreshResume();

  $('#copyBtn').addEventListener('click', async () => {
    const url = location.origin + location.pathname + '#' + code;
    try { await navigator.clipboard.writeText(url); toast('Enlace copiado'); }
    catch (e) { toast('Código: ' + code); }
  });
  $('#leaveLobby').addEventListener('click', () => leave());
  $('#menuBtn').addEventListener('click', () => {
    if (!leaveArm) { leaveArm = true; $('#menuBtn').textContent = '¿Seguro?'; setTimeout(() => { leaveArm = false; $('#menuBtn').textContent = 'Salir'; }, 3000); return; }
    leaveArm = false; $('#menuBtn').textContent = 'Salir'; leave();
  });
  $('#seats').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.swap != null) hostLobby('swap', Number(b.dataset.swap));
    if (b.dataset.kick != null) hostLobby('kick', Number(b.dataset.kick));
  });
  $('#segOcho').addEventListener('click', e => { const b = e.target.closest('button'); if (b) hostLobby('ocho', b.dataset.v === '1'); });
  $('#segTarget').addEventListener('click', e => { const b = e.target.closest('button'); if (b) hostLobby('target', Number(b.dataset.v)); });
  $('#startBtn').addEventListener('click', () => hostLobby('start'));

  function toggleCard(el) {
    if (!el || !V || V.phase !== 'discard' || V.discards[mySeat] != null) return;
    const c = el.dataset.card; selected.has(c) ? selected.delete(c) : selected.add(c);
    renderGame();
  }
  $('#hand').addEventListener('click', e => toggleCard(e.target.closest('.c')));
  $('#hand').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleCard(e.target.closest('.c')); } });
  $('#acts').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !V) return;
    if (b.dataset.amt) { betAmt = Number(b.dataset.amt); renderGame(); return; }
    const a = b.dataset.a; if (!a) return;
    if (a === 'ordago' && !ordagoArm) { ordagoArm = true; renderGame(); setTimeout(() => { if (ordagoArm) { ordagoArm = false; if (V) renderGame(); } }, 3500); return; }
    ordagoArm = false;
    if (a === 'discard') { if (!selected.size) return; send({ t: 'discard', cards: [...selected] }); selected.clear(); return; }
    if (a === 'envido') { send({ t: 'envido', n: betAmt }); betAmt = 2; return; }
    send({ t: a });
  });

  // Exponer para pruebas
  window.__mus = { get V() { return V; }, get S() { return S; }, get seat() { return mySeat; } };
})();
