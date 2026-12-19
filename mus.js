// Motor del mus (reglas). Lo ejecuta solo el anfitrión; los clientes reciben vistas filtradas.
(function (root) {
  'use strict';
  const SUITS = ['o', 'c', 'e', 'b']; // oros, copas, espadas, bastos
  const RANKS = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];
  const LANCE_NAMES = { grande: 'Grande', chica: 'Chica', pares: 'Pares', juego: 'Juego', punto: 'Punto' };
  const JUEGO_ORDER = [31, 32, 40, 37, 36, 35, 34, 33];

  const team = s => s % 2; // asientos 0 y 2 = pareja A, 1 y 3 = pareja B
  const cardRank = id => parseInt(id.slice(1), 10);

  function newDeck() {
    const d = [];
    for (const s of SUITS) for (const r of RANKS) d.push(s + r);
    return d;
  }
  function shuffle(a, rng) {
    rng = rng || Math.random;
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // Rango efectivo: con 8 reyes, los treses son reyes y los doses son ases.
  function eff(id, ocho) {
    const r = cardRank(id);
    if (ocho && r === 3) return 12;
    if (ocho && r === 2) return 1;
    return r;
  }
  function juegoSum(hand, ocho) {
    return hand.reduce((t, c) => { const r = eff(c, ocho); return t + (r >= 10 ? 10 : r); }, 0);
  }
  function lex(a, b) { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; }

  function paresInfo(hand, ocho) {
    const cnt = {};
    hand.forEach(c => { const r = eff(c, ocho); cnt[r] = (cnt[r] || 0) + 1; });
    const ranks = Object.keys(cnt).map(Number).sort((a, b) => b - a);
    const quad = ranks.find(r => cnt[r] === 4);
    if (quad !== undefined) return { type: 3, key: [quad, quad], pts: 3 };
    const trio = ranks.find(r => cnt[r] === 3);
    if (trio !== undefined) return { type: 2, key: [trio], pts: 2 };
    const pairs = ranks.filter(r => cnt[r] === 2);
    if (pairs.length === 2) return { type: 3, key: pairs, pts: 3 };
    if (pairs.length === 1) return { type: 1, key: pairs, pts: 1 };
    return null;
  }

  // Devuelve >0 si la mano a es mejor que b en ese lance.
  function compare(lance, a, b, ocho) {
    if (lance === 'grande') {
      return lex(a.map(c => eff(c, ocho)).sort((x, y) => y - x), b.map(c => eff(c, ocho)).sort((x, y) => y - x));
    }
    if (lance === 'chica') {
      return lex(b.map(c => eff(c, ocho)).sort((x, y) => x - y), a.map(c => eff(c, ocho)).sort((x, y) => x - y));
    }
    if (lance === 'pares') {
      const pa = paresInfo(a, ocho), pb = paresInfo(b, ocho);
      if (!pa || !pb) return (pa ? 1 : 0) - (pb ? 1 : 0);
      if (pa.type !== pb.type) return pa.type - pb.type;
      return lex(pa.key, pb.key);
    }
    if (lance === 'juego') {
      const ja = JUEGO_ORDER.indexOf(juegoSum(a, ocho)), jb = JUEGO_ORDER.indexOf(juegoSum(b, ocho));
      return (jb === -1 ? 99 : jb) - (ja === -1 ? 99 : ja);
    }
    if (lance === 'punto') return juegoSum(a, ocho) - juegoSum(b, ocho);
    throw new Error('lance desconocido ' + lance);
  }

  function orderFrom(start) { return [0, 1, 2, 3].map(i => (start + i) % 4); }

  // Ganador entre candidatos; en empate gana el más cercano a la mano.
  function winnerOf(S, lance, seats) {
    let best = null;
    for (const s of orderFrom(S.mano)) {
      if (!seats.includes(s)) continue;
      if (best === null || compare(lance, S.hands[s], S.hands[best], S.cfg.ocho) > 0) best = s;
    }
    return best;
  }

  function eligibleFor(S, lance) {
    const all = [0, 1, 2, 3];
    if (lance === 'pares') return all.filter(s => paresInfo(S.hands[s], S.cfg.ocho));
    if (lance === 'juego') return all.filter(s => juegoSum(S.hands[s], S.cfg.ocho) >= 31);
    return all;
  }

  function describeHand(hand, ocho) {
    const p = paresInfo(hand, ocho);
    const names = { 12: 'reyes', 11: 'caballos', 10: 'sotas', 1: 'ases', 2: 'doses', 3: 'treses', 4: 'cuatros', 5: 'cincos', 6: 'seises', 7: 'sietes' };
    let pares = 'Sin pares';
    if (p) {
      if (p.type === 3) pares = p.key[0] === p.key[1] ? 'Duples de ' + names[p.key[0]] : 'Duples (' + names[p.key[0]] + ' y ' + names[p.key[1]] + ')';
      else if (p.type === 2) pares = 'Medias de ' + names[p.key[0]];
      else pares = 'Pareja de ' + names[p.key[0]];
    }
    const j = juegoSum(hand, ocho);
    return { pares, juego: j >= 31 ? 'Juego: ' + j : 'Sin juego (' + j + ')', sum: j };
  }

  // ---------- Estado ----------
  function newState(cfg) {
    return {
      v: 1,
      cfg: Object.assign({ ocho: true, target: 40 }, cfg || {}),
      players: [null, null, null, null],
      score: [0, 0], games: [0, 0],
      dealer: 3, mano: 0,
      phase: 'lobby', deck: [], pile: [], hands: [[], [], [], []],
      turn: null, musRound: 0, discards: [null, null, null, null],
      lances: [], lanceIdx: 0, bet: null, results: {},
      said: ['', '', '', ''], log: [], conteo: null, winner: null, handNo: 0
    };
  }

  function log(S, txt) { S.log.push(txt); if (S.log.length > 40) S.log.shift(); }
  function pname(S, s) { return (S.players[s] && S.players[s].name) || ('Jugador ' + (s + 1)); }
  function teamName(S, t) { return pname(S, t) + ' y ' + pname(S, t + 2); }

  function draw(S, extra) {
    if (!S.deck.length) {
      if (S.pile.length) { S.deck = shuffle(S.pile); S.pile = []; log(S, 'Se barajan los descartes.'); }
      else if (extra && extra.length) { S.deck = shuffle(extra.splice(0)); log(S, 'Se barajan los descartes.'); }
      else throw new Error('No quedan cartas');
    }
    return S.deck.pop();
  }

  function startHand(S, rng) {
    S.handNo++;
    S.deck = shuffle(newDeck(), rng);
    S.pile = [];
    S.hands = [[], [], [], []];
    S.mano = (S.dealer + 1) % 4;
    for (let k = 0; k < 4; k++) for (const s of orderFrom(S.mano)) S.hands[s].push(S.deck.pop());
    S.phase = 'mus'; S.turn = S.mano; S.musRound = 0;
    S.discards = [null, null, null, null];
    S.lances = []; S.lanceIdx = 0; S.bet = null; S.results = {};
    S.said = ['', '', '', '']; S.conteo = null; S.winner = null;
    log(S, '— Mano ' + S.handNo + ': reparte ' + pname(S, S.dealer) + ', es mano ' + pname(S, S.mano) + '.');
  }

  function addPoints(S, t, n, why) {
    if (n <= 0 || S.phase === 'gameover') return false;
    S.score[t] += n;
    log(S, teamName(S, t) + ' +' + n + ' (' + why + ')');
    if (S.score[t] >= S.cfg.target) { endGame(S, t, 'llegan a ' + S.cfg.target); return true; }
    return false;
  }

  function endGame(S, t, why) {
    S.games[t]++;
    S.phase = 'gameover'; S.turn = null; S.bet = null;
    S.winner = { team: t, why };
    log(S, '¡Ganan ' + teamName(S, t) + '! (' + why + ')');
  }

  function startLances(S) {
    S.lances = ['grande', 'chica', 'pares', null];
    S.lanceIdx = 0; S.results = {};
    S.said = ['', '', '', ''];
    S.phase = 'lance';
    setupLance(S);
  }

  function setupLance(S) {
    while (S.lanceIdx < 4) {
      let lance = S.lances[S.lanceIdx];
      if (lance === null) {
        const anyJ = eligibleFor(S, 'juego').length > 0;
        lance = S.lances[3] = anyJ ? 'juego' : 'punto';
      }
      const el = eligibleFor(S, lance);
      if (lance === 'pares' || lance === 'juego') {
        const decl = [0, 1, 2, 3].map(s => pname(S, s) + (el.includes(s) ? ' sí' : ' no')).join(', ');
        log(S, LANCE_NAMES[lance] + ': ' + decl + '.');
        S.said = [0, 1, 2, 3].map(s => el.includes(s) ? 'Tengo ' + lance : 'No tengo');
      } else S.said = ['', '', '', ''];
      const teams = new Set(el.map(team));
      if (teams.size < 2) {
        S.results[lance] = { status: 'none' };
        S.lanceIdx++;
        continue;
      }
      S.bet = { lance, eligible: el, open: true, queue: orderFrom(S.mano).filter(s => el.includes(s)), bettorTeam: null, prev: 0, total: 0 };
      S.turn = S.bet.queue[0];
      return;
    }
    doConteo(S);
  }

  function finishLance(S, res) {
    S.results[S.bet.lance] = res;
    S.bet = null; S.turn = null;
    S.lanceIdx++;
    if (S.phase === 'gameover') return;
    setupLance(S);
  }

  function tantos(S, lance, t) {
    const o = S.cfg.ocho;
    if (lance === 'pares') return [t, t + 2].reduce((a, s) => { const p = paresInfo(S.hands[s], o); return a + (p ? p.pts : 0); }, 0);
    if (lance === 'juego') return [t, t + 2].reduce((a, s) => { const j = juegoSum(S.hands[s], o); return a + (j === 31 ? 3 : j >= 31 ? 2 : 0); }, 0);
    if (lance === 'punto') return 1;
    return 0;
  }

  function doConteo(S) {
    S.phase = 'conteo'; S.turn = null; S.bet = null; S.said = ['', '', '', ''];
    const rows = [];
    for (const lance of S.lances) {
      const r = S.results[lance];
      const el = eligibleFor(S, lance);
      if (!el.length) { rows.push({ lance, text: 'Nadie tiene', pts: 0, team: null }); continue; }
      const w = winnerOf(S, lance, el), t = team(w);
      let pts = 0, parts = [];
      if (r.status === 'querido') { pts += r.stake; parts.push('envite ' + r.stake); }
      if (r.status === 'paso' && (lance === 'grande' || lance === 'chica')) { pts += 1; parts.push('en paso 1'); }
      if (r.status === 'rechazado') parts.push('no quisieron (ya cobrado)');
      const tt = tantos(S, lance, t);
      if (tt) { pts += tt; parts.push((lance === 'punto' ? 'punto ' : 'tantos ') + tt); }
      rows.push({ lance, winner: w, team: t, pts, text: parts.join(' + ') || '—' });
    }
    S.conteo = rows;
    for (const row of rows) {
      if (row.team === null || !row.pts) continue;
      if (addPoints(S, row.team, row.pts, LANCE_NAMES[row.lance])) break;
    }
  }

  // ---------- Acciones ----------
  function apply(S, seat, a, rng) {
    if (!a || typeof a.t !== 'string') return 'Acción no válida';
    const p = S.phase;
    if (a.t === 'next') {
      if (p !== 'conteo') return 'Ahora no';
      S.dealer = (S.dealer + 1) % 4; startHand(S, rng); return null;
    }
    if (a.t === 'newgame') {
      if (p !== 'gameover') return 'Ahora no';
      S.score = [0, 0]; S.dealer = (S.dealer + 1) % 4; startHand(S, rng); return null;
    }
    if (a.t === 'discard') {
      if (p !== 'discard') return 'Ahora no';
      if (S.discards[seat]) return 'Ya has descartado';
      const cards = Array.isArray(a.cards) ? a.cards.filter((c, i, arr) => arr.indexOf(c) === i) : [];
      if (cards.length < 1 || cards.length > 4) return 'Elige de 1 a 4 cartas';
      if (!cards.every(c => S.hands[seat].includes(c))) return 'Esas cartas no son tuyas';
      S.discards[seat] = cards;
      S.said[seat] = 'Descarta ' + cards.length;
      if (S.discards.every(Boolean)) dealDiscards(S);
      return null;
    }
    if (seat !== S.turn) return 'No es tu turno';
    if (p === 'mus') {
      if (a.t === 'mus') {
        S.said[seat] = 'Mus';
        const next = (seat + 1) % 4;
        if (next === S.mano) {
          S.phase = 'discard'; S.turn = null; S.discards = [null, null, null, null];
          S.said = ['', '', '', ''];
          log(S, 'Todos piden mus. A descartar.');
        } else S.turn = next;
        return null;
      }
      if (a.t === 'nomus') {
        log(S, pname(S, seat) + ' corta: no hay mus.');
        startLances(S);
        return null;
      }
      return 'Elige mus o no hay mus';
    }
    if (p === 'lance') return betAction(S, seat, a);
    return 'Ahora no';
  }

  function dealDiscards(S) {
    const cur = [];
    for (const s of orderFrom(S.mano)) {
      const d = S.discards[s];
      S.hands[s] = S.hands[s].filter(c => !d.includes(c));
      cur.push(...d);
    }
    for (const s of orderFrom(S.mano)) {
      const need = 4 - S.hands[s].length;
      for (let i = 0; i < need; i++) S.hands[s].push(draw(S, cur));
    }
    S.pile.push(...cur);
    S.musRound++;
    log(S, 'Descartes: ' + orderFrom(S.mano).map(s => pname(S, s) + ' ' + S.discards[s].length).join(', ') + '.');
    S.discards = [null, null, null, null];
    S.said = ['', '', '', ''];
    S.phase = 'mus'; S.turn = S.mano;
  }

  function opponentsAfter(S, s) {
    return [1, 2, 3].map(i => (s + i) % 4).filter(x => team(x) !== team(s) && S.bet.eligible.includes(x));
  }

  function betAction(S, seat, a) {
    const b = S.bet, L = LANCE_NAMES[b.lance];
    const who = pname(S, seat);
    if (b.open) {
      if (a.t === 'paso') {
        S.said[seat] = 'Paso';
        b.queue.shift();
        if (!b.queue.length) { log(S, L + ': en paso.'); finishLance(S, { status: 'paso' }); }
        else S.turn = b.queue[0];
        return null;
      }
      if (a.t === 'envido') {
        const n = Math.floor(Number(a.n));
        if (!(n >= 2 && n <= 99)) return 'Envite no válido';
        b.open = false; b.bettorTeam = team(seat); b.prev = 1; b.total = n;
        S.said[seat] = n === 2 ? 'Envido' : 'Envido ' + n;
        log(S, L + ': ' + who + ' envida ' + n + '.');
        b.queue = opponentsAfter(S, seat); S.turn = b.queue[0];
        return null;
      }
      if (a.t === 'ordago') {
        b.open = false; b.bettorTeam = team(seat); b.prev = 1; b.total = 'ordago';
        S.said[seat] = '¡Órdago!';
        log(S, L + ': ¡' + who + ' echa órdago!');
        b.queue = opponentsAfter(S, seat); S.turn = b.queue[0];
        return null;
      }
      return 'Puedes pasar, envidar o echar órdago';
    }
    // Hay un envite abierto y respondo
    if (a.t === 'quiero') {
      S.said[seat] = 'Quiero';
      if (b.total === 'ordago') {
        log(S, L + ': ' + who + ' quiere el órdago. Se enseñan las cartas.');
        const w = winnerOf(S, b.lance, b.eligible);
        S.conteo = [{ lance: b.lance, winner: w, team: team(w), pts: 0, text: 'Órdago' }];
        endGame(S, team(w), 'órdago a ' + L.toLowerCase());
        return null;
      }
      log(S, L + ': ' + who + ' quiere (' + b.total + ').');
      finishLance(S, { status: 'querido', stake: b.total });
      return null;
    }
    if (a.t === 'noquiero') {
      S.said[seat] = 'No quiero';
      b.queue.shift();
      if (b.queue.length) { S.turn = b.queue[0]; return null; }
      log(S, L + ': no quieren.');
      const t = b.bettorTeam, prev = b.prev;
      const ended = addPoints(S, t, prev, L + ', no quiso');
      if (ended) { S.results[b.lance] = { status: 'rechazado', to: t, pts: prev }; S.bet = null; return null; }
      finishLance(S, { status: 'rechazado', to: t, pts: prev });
      return null;
    }
    if (a.t === 'envido') {
      if (b.total === 'ordago') return 'No se puede subir un órdago';
      const n = Math.floor(Number(a.n));
      if (!(n >= 2 && n <= 99)) return 'Subida no válida';
      b.prev = b.total; b.total = b.total + n; b.bettorTeam = team(seat);
      S.said[seat] = n + ' más';
      log(S, L + ': ' + who + ' sube ' + n + ' más (' + b.total + ').');
      b.queue = opponentsAfter(S, seat); S.turn = b.queue[0];
      return null;
    }
    if (a.t === 'ordago') {
      if (b.total === 'ordago') return 'Ya hay órdago';
      b.prev = b.total; b.total = 'ordago'; b.bettorTeam = team(seat);
      S.said[seat] = '¡Órdago!';
      log(S, L + ': ¡' + who + ' echa órdago!');
      b.queue = opponentsAfter(S, seat); S.turn = b.queue[0];
      return null;
    }
    return 'Puedes querer, no querer o subir';
  }

  // Vista para un asiento: oculta las cartas ajenas salvo al enseñar.
  function viewFor(S, seat) {
    const V = JSON.parse(JSON.stringify(S));
    const reveal = S.phase === 'conteo' || S.phase === 'gameover';
    V.hands = S.hands.map((h, i) => (i === seat || reveal) ? h.slice() : h.map(() => 'x'));
    V.deck = S.deck.length; V.pile = S.pile.length;
    V.discards = S.discards.map((d, i) => i === seat ? d : (d ? d.length : null));
    V.players = S.players.map(p => p && { name: p.name, connected: !!p.connected });
    return V;
  }

  const api = { newDeck, shuffle, eff, juegoSum, paresInfo, compare, winnerOf, eligibleFor, describeHand,
    newState, startHand, apply, viewFor, team, LANCE_NAMES, orderFrom, tantos };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Mus = api;
})(this);
