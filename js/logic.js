/* =========================================================================
   Combinou — regras do jogo (funções puras, sem tela e sem armazenamento)
   ========================================================================= */
(function (CB) {
  'use strict';

  function rand(n) {
    if (window.crypto && window.crypto.getRandomValues) {
      const a = new Uint32Array(1);
      window.crypto.getRandomValues(a);
      return a[0] % n;
    }
    return Math.floor(Math.random() * n);
  }

  /**
   * Gerador com semente (mesma semente = mesmo sorteio).
   * Assim os dois celulares chegam exatamente ao mesmo baralho.
   */
  function rng(seedText) {
    let h = 1779033703 ^ seedText.length;
    for (let i = 0; i < seedText.length; i++) {
      h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    let a = h >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Embaralha sem alterar o original (Fisher–Yates). `rnd` opcional = sorteio com semente. */
  function shuffle(arr, rnd) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = rnd ? Math.floor(rnd() * (i + 1)) : rand(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** Média dos dois pedidos, arredondada para cima. Ex.: (20 + 15) / 2 = 17,5 → 18 */
  function sessionTotal(a, b) {
    return Math.ceil((Number(a) + Number(b)) / 2);
  }

  /**
   * Monta o baralho da sessão.
   * - As opções adicionadas por vocês entram sempre.
   * - O resto é sorteado do conjunto, sem repetir.
   * - Se as adicionadas passarem do total, o total cresce para caber todas.
   * - O total nunca passa do número de opções disponíveis.
   */
  function buildDeck(poolIds, customIds, requested, rnd) {
    const pool = [...new Set(poolIds)];
    const poolSet = new Set(pool);
    const customs = [...new Set(customIds)].filter((id) => poolSet.has(id));
    const target = Math.min(Math.max(requested, customs.length), pool.length);
    const customSet = new Set(customs);
    const rest = shuffle(pool.filter((id) => !customSet.has(id)), rnd)
      .slice(0, Math.max(0, target - customs.length));
    return shuffle(customs.concat(rest), rnd);
  }

  /** Sorteia um novo lote de cartões que ainda não estão no baralho. */
  function nextBatch(poolIds, deck, size, rnd) {
    const inDeck = new Set(deck);
    return shuffle(poolIds.filter((id) => !inDeck.has(id)), rnd).slice(0, size);
  }

  function swipedCount(s, p) {
    if (!s || !s.deck) return 0;
    const sw = s.swipes[p] || {};
    return s.deck.filter((id) => id in sw).length;
  }

  function isDone(s, p) {
    return !!(s && s.deck && s.deck.length && swipedCount(s, p) >= s.deck.length);
  }

  /** Match = os dois deram "gostei". */
  function matches(s) {
    if (!s || !s.deck) return [];
    return s.deck.filter((id) => s.swipes.p1[id] === true && s.swipes.p2[id] === true);
  }

  function validRanking(r, ids) {
    return Array.isArray(r) && r.length === ids.length && ids.every((id) => r.includes(id));
  }

  /**
   * Resultado final a partir das duas ordens (1 = favorita).
   * - Pontos (ordem final): cada pessoa dá N pontos para a 1ª, N-1 para a 2ª…
   * - Compatibilidade da opção: todo match já começa com 50% (os dois curtiram);
   *   os outros 50% dependem de quão perto vocês a colocaram no ranking.
   * - Compatibilidade geral: média das compatibilidades.
   */
  function score(ids, r1, r2, tieBreak) {
    const N = ids.length;
    const rows = ids.map((id) => {
      const a = r1.indexOf(id) + 1;
      const b = r2.indexOf(id) + 1;
      const points = (N - a + 1) + (N - b + 1);
      const compat = N <= 1 ? 100 : Math.round(100 - (Math.abs(a - b) / (N - 1)) * 50);
      return { id, r1: a, r2: b, points, compat };
    });
    rows.sort((x, y) =>
      y.points - x.points || y.compat - x.compat || Math.min(x.r1, x.r2) - Math.min(y.r1, y.r2));

    const top = rows[0];
    const tied = rows.filter((r) => r.points === top.points && r.compat === top.compat);
    if (tied.length > 1 && tieBreak && tied.some((r) => r.id === tieBreak)) {
      const i = rows.findIndex((r) => r.id === tieBreak);
      rows.unshift(rows.splice(i, 1)[0]);
    }
    const overall = Math.round(rows.reduce((acc, r) => acc + r.compat, 0) / rows.length);
    return { rows, overall, tied: tied.map((r) => r.id), isTie: tied.length > 1 && !tied.some((r) => r.id === tieBreak) };
  }

  CB.logic = {
    rand, rng, shuffle, sessionTotal, buildDeck, nextBatch,
    swipedCount, isDone, matches, validRanking, score,
  };
})(window.CB = window.CB || {});
