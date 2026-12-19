const M = require('./mus.js');
const assert = require('assert');
let fails = 0;
function t(name, fn) { try { fn(); } catch (e) { fails++; console.log('FALLO', name, e.message); } }
const ocho = true;
const better = (l, a, b, o = ocho) => M.compare(l, a, b, o) > 0;

// Grande / chica
t('grande rey>caballo', () => assert(better('grande', ['o12', 'c1', 'e1', 'b1'], ['o11', 'c11', 'e11', 'b11'])));
t('grande 3 es rey con 8 reyes', () => assert.strictEqual(M.compare('grande', ['o3', 'c1', 'e4', 'b5'], ['o12', 'c1', 'e4', 'b5'], true), 0));
t('grande 3 no es rey con 4 reyes', () => assert(better('grande', ['o12', 'c1', 'e4', 'b5'], ['o3', 'c1', 'e4', 'b5'], false)));
t('chica ases ganan', () => assert(better('chica', ['o1', 'c1', 'e4', 'b5'], ['o1', 'c4', 'e4', 'b5'])));
t('chica 2 es as', () => assert.strictEqual(M.compare('chica', ['o2', 'c1', 'e4', 'b5'], ['o1', 'c1', 'e4', 'b5'], true), 0));
// Pares
t('duples > medias', () => assert(better('pares', ['o1', 'c1', 'e4', 'b4'], ['o12', 'c12', 'e12', 'b5'])));
t('medias > pareja', () => assert(better('pares', ['o4', 'c4', 'e4', 'b5'], ['o12', 'c12', 'e11', 'b5'])));
t('pareja reyes > pareja caballos', () => assert(better('pares', ['o12', 'c3', 'e4', 'b5'], ['o11', 'c11', 'e4', 'b5'])));
t('duples de reyes (4 iguales) > duples rey-caballo', () => assert(better('pares', ['o12', 'c12', 'e3', 'b3'], ['o12', 'c12', 'e11', 'b11'])));
t('duples rey-sota < duples rey-caballo', () => assert(better('pares', ['o12', 'c12', 'e11', 'b11'], ['o12', 'c12', 'e10', 'b10'])));
t('puntos pares', () => {
  assert.strictEqual(M.paresInfo(['o12', 'c12', 'e4', 'b5'], ocho).pts, 1);
  assert.strictEqual(M.paresInfo(['o12', 'c12', 'e12', 'b5'], ocho).pts, 2);
  assert.strictEqual(M.paresInfo(['o12', 'c12', 'e5', 'b5'], ocho).pts, 3);
  assert.strictEqual(M.paresInfo(['o12', 'c4', 'e5', 'b6'], ocho), null);
});
// Juego
t('31 > 32 > 40 > 37 > 33', () => {
  assert(better('juego', ['o12', 'c12', 'e10', 'b1'], ['o12', 'c12', 'e10', 'b2'], false)); // 31 vs 32
  assert(better('juego', ['o12', 'c12', 'e10', 'b2'], ['o12', 'c12', 'e10', 'b11'], false)); // 32 vs 40
  assert(better('juego', ['o12', 'c12', 'e10', 'b11'], ['o12', 'c12', 'e10', 'b7'])); // 40 vs 37
  assert(better('juego', ['o12', 'c12', 'e7', 'b6'], ['o12', 'c12', 'e7', 'b6'].map(x => x)) === false);
});
t('suma juego con 8 reyes', () => assert.strictEqual(M.juegoSum(['o3', 'c2', 'e10', 'b7'], true), 28));
t('punto', () => assert(better('punto', ['o7', 'c7', 'e6', 'b5'], ['o7', 'c7', 'e6', 'b4'])));

// Empate gana la mano
t('empate mano', () => {
  const S = M.newState(); S.mano = 2;
  S.hands = [['o12', 'c1', 'e4', 'b5'], ['o4', 'c4', 'e4', 'b4'], ['c12', 'o1', 'b4', 'e5'], ['o5', 'c5', 'e5', 'b6']];
  assert.strictEqual(M.winnerOf(S, 'grande', [0, 1, 2, 3]), 2);
  S.mano = 3; assert.strictEqual(M.winnerOf(S, 'grande', [0, 1, 2, 3]), 0);
});

// Flujo dirigido: envites y puntos
function setup(hands, mano = 0) {
  const S = M.newState({ ocho: true, target: 40 });
  S.players = ['A', 'B', 'C', 'D'].map((n, i) => ({ name: n, pid: 'p' + i, connected: true }));
  S.dealer = (mano + 3) % 4; M.startHand(S);
  S.hands = hands.map(h => h.slice());
  return S;
}
const ok = r => assert.strictEqual(r, null);
t('flujo completo con envites', () => {
  // A(0) y C(2) vs B(1) y D(3). Mano A.
  const S = setup([
    ['o12', 'c12', 'e12', 'b1'], // A: medias reyes, 31 juego
    ['o1', 'c1', 'e4', 'b4'],   // B: duples, chica
    ['o11', 'c10', 'e7', 'b5'], // C: nada, 32? 10+10+7+5=32 juego
    ['o6', 'c5', 'e6', 'b7']    // D: pareja seises, 24
  ]);
  ok(M.apply(S, 0, { t: 'nomus' }));
  assert.strictEqual(S.bet.lance, 'grande');
  // Grande: A envida 2, B no, D no -> A/C +1
  ok(M.apply(S, 0, { t: 'envido', n: 2 }));
  assert.strictEqual(S.turn, 1);
  ok(M.apply(S, 1, { t: 'noquiero' }));
  assert.strictEqual(S.turn, 3);
  ok(M.apply(S, 3, { t: 'noquiero' }));
  assert.deepStrictEqual(S.score, [1, 0]);
  // Chica: todos pasan
  assert.strictEqual(S.bet.lance, 'chica');
  for (const s of [0, 1, 2, 3]) ok(M.apply(S, s, { t: 'paso' }));
  // Pares: A, B, D tienen. A pasa, B envida 2, C no juega (no tiene), A sube 5 (7), B quiere
  assert.strictEqual(S.bet.lance, 'pares');
  assert.deepStrictEqual(S.bet.eligible, [0, 1, 3]);
  ok(M.apply(S, 0, { t: 'paso' }));
  ok(M.apply(S, 1, { t: 'envido', n: 2 }));
  assert.strictEqual(S.turn, 0);
  ok(M.apply(S, 0, { t: 'envido', n: 5 }));
  assert.deepStrictEqual(S.bet.queue, [1, 3]);
  ok(M.apply(S, 1, { t: 'quiero' }));
  // Juego: A (31) y C (32) tienen, B/D no -> sin envite
  assert.strictEqual(S.phase, 'conteo');
  // Conteo: grande paso? no: rechazado (ya cobrado). Chica paso -> B (ases, duples 1,1,4,4) gana chica 1.
  // Pares: B duples (ases y cuatros) vs A medias -> B gana: 7 + tantos B(3)+D(1)=11
  // Juego: A 31 (3) + C 32 (2) = 5 para A/C
  const byL = Object.fromEntries(S.conteo.map(r => [r.lance, r]));
  assert.strictEqual(byL.chica.team, 1); assert.strictEqual(byL.chica.pts, 1);
  assert.strictEqual(byL.pares.team, 1); assert.strictEqual(byL.pares.pts, 11);
  assert.strictEqual(byL.juego.team, 0); assert.strictEqual(byL.juego.pts, 5);
  assert.strictEqual(byL.grande.pts, 0);
  assert.deepStrictEqual(S.score, [6, 12]);
});
t('el compañero puede querer tras un no quiero', () => {
  const S = setup([['o12', 'c4', 'e5', 'b6'], ['o11', 'c4', 'e5', 'b6'], ['o10', 'c4', 'e5', 'b6'], ['o7', 'c4', 'e5', 'b6']]);
  ok(M.apply(S, 0, { t: 'nomus' }));
  ok(M.apply(S, 0, { t: 'envido', n: 2 }));
  ok(M.apply(S, 1, { t: 'noquiero' }));
  ok(M.apply(S, 3, { t: 'quiero' }));
  assert.strictEqual(S.results.grande.status, 'querido');
  assert.strictEqual(S.results.grande.stake, 2);
});
t('no quiero tras subida paga lo anterior', () => {
  const S = setup([['o12', 'c4', 'e5', 'b6'], ['o11', 'c4', 'e5', 'b6'], ['o10', 'c4', 'e5', 'b6'], ['o7', 'c4', 'e5', 'b6']]);
  ok(M.apply(S, 0, { t: 'nomus' }));
  ok(M.apply(S, 0, { t: 'envido', n: 2 }));
  ok(M.apply(S, 1, { t: 'envido', n: 5 })); // 7
  ok(M.apply(S, 2, { t: 'noquiero' }));
  ok(M.apply(S, 0, { t: 'noquiero' }));
  assert.deepStrictEqual(S.score, [0, 2]);
});
t('órdago querido termina la partida', () => {
  const S = setup([['o12', 'c4', 'e5', 'b6'], ['o11', 'c4', 'e5', 'b6'], ['o10', 'c4', 'e5', 'b6'], ['o7', 'c4', 'e5', 'b6']]);
  ok(M.apply(S, 0, { t: 'nomus' }));
  ok(M.apply(S, 0, { t: 'paso' }));
  ok(M.apply(S, 1, { t: 'ordago' }));
  assert.strictEqual(S.turn, 2);
  ok(M.apply(S, 2, { t: 'quiero' }));
  assert.strictEqual(S.phase, 'gameover');
  assert.strictEqual(S.winner.team, 0); // A tiene rey
  assert.deepStrictEqual(S.games, [1, 0]);
});
t('turno ajeno rechazado', () => {
  const S = setup([['o12', 'c4', 'e5', 'b6'], ['o11', 'c4', 'e5', 'b6'], ['o10', 'c4', 'e5', 'b6'], ['o7', 'c4', 'e5', 'b6']]);
  assert.notStrictEqual(M.apply(S, 1, { t: 'nomus' }), null);
});
t('mus y descartes conservan cartas', () => {
  const S = setup([['o12', 'c4', 'e5', 'b6'], ['o11', 'c4', 'e5', 'b6'], ['o10', 'c4', 'e5', 'b6'], ['o7', 'c4', 'e5', 'b6']]);
  M.startHand(S);
  for (const s of [0, 1, 2, 3]) ok(M.apply(S, (S.mano + s) % 4, { t: 'mus' }));
  assert.strictEqual(S.phase, 'discard');
  for (const s of [0, 1, 2, 3]) ok(M.apply(S, s, { t: 'discard', cards: S.hands[s].slice(0, 4) }));
  assert.strictEqual(S.phase, 'mus');
  const all = [...S.deck, ...S.pile, ...S.hands.flat()];
  assert.strictEqual(all.length, 40); assert.strictEqual(new Set(all).size, 40);
});

// Simulación aleatoria
function rnd(n) { return Math.floor(Math.random() * n); }
let hands = 0, games = 0, ordagos = 0;
t('simulación', () => {
  for (let g = 0; g < 3000; g++) {
    const S = M.newState({ ocho: Math.random() < 0.7, target: [30, 40][rnd(2)] });
    S.players = ['A', 'B', 'C', 'D'].map((n, i) => ({ name: n, pid: 'p' + i, connected: true }));
    M.startHand(S);
    let steps = 0;
    while (S.phase !== 'gameover') {
      if (++steps > 20000) throw new Error('bucle infinito');
      const all = [...S.deck, ...S.pile, ...S.hands.flat()];
      if (all.length !== 40 || new Set(all).size !== 40) throw new Error('cartas perdidas ' + all.length);
      if (S.hands.some(h => h.length !== 4)) throw new Error('mano sin 4 cartas');
      // vistas: nunca filtrar cartas ajenas en juego
      if (S.phase !== 'conteo') for (let s = 0; s < 4; s++) {
        const V = M.viewFor(S, s);
        V.hands.forEach((h, i) => { if (i !== s && h.some(c => c !== 'x')) throw new Error('fuga de cartas'); });
      }
      let a, seat = S.turn;
      if (S.phase === 'conteo') { a = { t: 'next' }; seat = rnd(4); hands++; }
      else if (S.phase === 'discard') { seat = S.discards.findIndex(d => !d); const h = S.hands[seat]; a = { t: 'discard', cards: shuffleCopy(h).slice(0, 1 + rnd(4)) }; }
      else if (S.phase === 'mus') a = { t: Math.random() < 0.6 ? 'mus' : 'nomus' };
      else if (S.phase === 'lance') {
        const b = S.bet;
        const opts = b.open ? ['paso', 'paso', 'paso', 'envido', 'ordago'] : (b.total === 'ordago' ? ['quiero', 'noquiero', 'noquiero'] : ['quiero', 'noquiero', 'envido', 'ordago']);
        let pick = opts[rnd(opts.length)];
        if (pick === 'ordago' && Math.random() < 0.8) pick = b.open ? 'paso' : 'noquiero';
        a = { t: pick, n: 2 + rnd(5) };
        if (pick === 'quiero' && b.total === 'ordago') ordagos++;
      }
      const before = S.score.slice();
      const err = M.apply(S, seat, a);
      if (err) throw new Error('acción rechazada: ' + err + ' ' + JSON.stringify(a) + ' fase ' + S.phase);
      if (S.score[0] < before[0] || S.score[1] < before[1]) { if (!(a.t === 'newgame')) throw new Error('puntos bajan'); }
      // Ninguna acción fuera de turno debe aceptarse
    }
    if (!(S.score[S.winner.team] >= S.cfg.target || S.winner.why.startsWith('órdago'))) throw new Error('ganador sin puntos');
    games++;
  }
});
function shuffleCopy(a) { return M.shuffle(a.slice()); }
console.log(`Partidas: ${games}, manos: ${hands}, órdagos queridos: ${ordagos}, fallos: ${fails}`);
process.exit(fails ? 1 : 0);
