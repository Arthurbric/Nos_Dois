/* =========================================================================
   Combinou — camada de armazenamento
   -------------------------------------------------------------------------
   1) ADAPTADORES: guardam valores por chave. Dois prontos:
        - local:    localStorage (um aparelho só)
        - firebase: Firebase Realtime Database (sincroniza os dois celulares)
      Interface (tudo retorna Promise, menos watch/onStatus):
        get(key) · set(key, value) · patch(key, parcial) · remove(key) · clear()
        watch(prefixo, callback) -> desligar · onStatus(callback) -> desligar
   2) REPOSITÓRIO (CB.db): as operações do app. As telas só falam com ele.

   Para não perder dados quando os dois usam o app ao mesmo tempo, cada pessoa
   grava só a sua parte da sessão (session:<cat>:p1 / :p2). A parte comum
   (session:<cat>:meta) só muda em passos que dão o mesmo resultado nos dois
   aparelhos (o sorteio usa uma semente compartilhada).
   ========================================================================= */
(function (CB) {
  'use strict';

  const PREFIX = 'combinou:v1:';
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const uid = (p = 'id') => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => x != null) : (isObj(v) ? Object.values(v).filter((x) => x != null) : []));
  const uniq = (a) => [...new Set(a)];

  /* ------------------------- Adaptador: local ------------------------- */
  function createLocalAdapter() {
    let ls = null;
    try {
      const k = PREFIX + '__test';
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
      ls = window.localStorage;
    } catch (e) { ls = null; }
    const mem = new Map();
    const rawGet = (k) => (ls ? ls.getItem(PREFIX + k) : mem.get(k));
    const rawSet = (k, v) => (ls ? ls.setItem(PREFIX + k, v) : mem.set(k, v));
    const rawDel = (k) => (ls ? ls.removeItem(PREFIX + k) : mem.delete(k));
    const watchers = new Set();

    // outra aba do mesmo navegador mudou algo
    window.addEventListener('storage', (e) => {
      if (!e.key || !e.key.startsWith(PREFIX)) return;
      const k = e.key.slice(PREFIX.length);
      watchers.forEach((w) => { if (k.startsWith(w.prefix)) w.cb(); });
    });

    const A = {
      kind: 'local',
      name: ls ? 'Só neste aparelho (navegador)' : 'Memória (os dados somem ao fechar)',
      persistent: !!ls,
      ready: Promise.resolve(),
      async get(key) {
        const raw = rawGet(key);
        if (raw == null) return null;
        try { return JSON.parse(raw); } catch (e) { return null; }
      },
      async set(key, value) { rawSet(key, JSON.stringify(value)); return value; },
      async patch(key, partial) {
        const cur = isObj(await A.get(key)) ? await A.get(key) : {};
        Object.entries(partial).forEach(([k, v]) => { if (v === null) delete cur[k]; else cur[k] = v; });
        await A.set(key, cur);
      },
      async remove(key) { rawDel(key); },
      async clear() {
        if (!ls) { mem.clear(); return; }
        const keys = [];
        for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && k.startsWith(PREFIX)) keys.push(k); }
        keys.forEach((k) => ls.removeItem(k));
      },
      watch(prefix, cb) { const w = { prefix, cb }; watchers.add(w); return () => watchers.delete(w); },
      onStatus(cb) { cb('local'); return () => {}; },
    };
    return A;
  }

  /* --------------------- Adaptador: Firebase (nuvem) --------------------- */
  /**
   * Usa o SDK oficial do Firebase (WebSocket, reconexão e fila offline).
   * Mantém um espelho local da pasta do casal para leituras instantâneas.
   * Todos os dados ficam em /casais/<código do casal>/...
   */
  function createFirebaseAdapter({ url, code, emulatorHost }) {
    const fb = window.firebase;
    const app = fb.initializeApp({ databaseURL: url }, `combinou-${Date.now()}`);
    const db = app.database();
    if (emulatorHost) {
      const [h, p] = String(emulatorHost).split(':');
      db.useEmulator(h, Number(p));
    }
    const base = `casais/${code}`;
    const toPath = (key) => String(key).split(':');
    const ref = (key) => db.ref(`${base}/${toPath(key).join('/')}`);
    let tree = {};
    const watchers = new Set();
    const statusCbs = new Set();
    let status = 'connecting';

    const getAt = (path) => path.reduce((o, k) => (isObj(o) || Array.isArray(o) ? o[k] : undefined), tree);
    const setAt = (path, value) => {
      let o = tree;
      for (let i = 0; i < path.length - 1; i++) {
        if (!isObj(o[path[i]]) && !Array.isArray(o[path[i]])) o[path[i]] = {};
        o = o[path[i]];
      }
      const last = path[path.length - 1];
      if (value === undefined || value === null) delete o[last]; else o[last] = value;
    };
    const snapOf = (path) => JSON.stringify(getAt(path) == null ? null : getAt(path));
    const notify = () => watchers.forEach((w) => {
      const s = snapOf(w.path);
      if (s !== w.last) { w.last = s; try { w.cb(); } catch (e) { console.error(e); } }
    });
    const setStatus = (s) => { status = s; statusCbs.forEach((cb) => cb(s)); };
    const fail = (e) => {
      console.error(e);
      if (CB.ui) CB.ui.toast('Não consegui salvar no servidor. Confira a internet.', { icon: '⚠️', ms: 4000 });
    };

    const ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Tempo esgotado ao conectar')), 20000);
      db.ref(base).on('value', (snap) => {
        tree = snap.val() || {};
        clearTimeout(timer);
        resolve();
        notify();
      }, (err) => {
        clearTimeout(timer);
        setStatus('denied');
        reject(err);
      });
    });
    db.ref('.info/connected').on('value', (s) => setStatus(s.val() ? 'online' : 'offline'));

    const A = {
      kind: 'firebase',
      name: 'Sincronizado entre os celulares (Firebase)',
      persistent: true,
      ready,
      code,
      async get(key) { const v = getAt(toPath(key)); return v === undefined ? null : clone(v); },
      async set(key, value) {
        const v = clone(value);
        setAt(toPath(key), v);
        notify();
        ref(key).set(v === undefined ? null : v).catch(fail);
        return value;
      },
      async patch(key, partial) {
        const p = toPath(key);
        const clean = clone(partial);
        Object.entries(clean).forEach(([k, v]) => setAt(p.concat(k), v));
        notify();
        ref(key).update(clean).catch(fail);
      },
      async remove(key) {
        setAt(toPath(key), undefined);
        notify();
        ref(key).remove().catch(fail);
      },
      async clear() {
        tree = {};
        notify();
        await db.ref(base).remove();
      },
      watch(prefix, cb) {
        const w = { path: toPath(prefix), cb, last: null };
        w.last = snapOf(w.path);
        watchers.add(w);
        return () => watchers.delete(w);
      },
      onStatus(cb) { statusCbs.add(cb); cb(status); return () => statusCbs.delete(cb); },
      disconnect() { try { db.ref(base).off(); app.delete(); } catch (e) { /* ok */ } },
    };
    return A;
  }

  /* ----------------------------- Padrões ----------------------------- */
  // Usuários fixos (pedidos pelo casal). Dá para mudar nomes e PINs no admin.
  const USERS_VERSION = 2;
  function defaultSettings() {
    return {
      usersVersion: USERS_VERSION,
      names: { p1: 'Arash', p2: 'Vitória ❤️' },
      pins: {},   // nunca ficam no código: cada um cria o seu no primeiro acesso e ele fica só no espaço do casal
      batchSize: 10,
    };
  }

  function newMeta(cat, gen = 1) {
    return {
      id: `${cat}-g${gen}`,     // mesmo id nos dois aparelhos (evita sessões duplicadas)
      cat,
      gen,
      salt: Math.random().toString(36).slice(2, 10),
      round: 1,
      seen: [],                  // opções já mostradas em rodadas salvas
      createdAt: Date.now(),
      deck: null,                // cartões sorteados (sem os extras de cada um)
      requested: null,
      baseSize: null,
      batches: 0,
      lastBatch: null,
      rankFor: null,             // conjunto de matches que já foi para a ordenação
      tieBreak: null,
    };
  }

  function normMeta(m) {
    const d = newMeta(m.cat || 'x', m.gen || 1);
    return {
      ...d, ...m,
      seen: arr(m.seen),
      deck: m.deck == null ? null : arr(m.deck),
      batches: Number(m.batches) || 0,
      round: Number(m.round) || 1,
    };
  }

  const emptyPerson = (sid) => ({ sid, ready: false, count: null, added: [], extra: [], swipes: {}, ranking: null });
  function normPerson(x, sid) {
    if (!isObj(x) || x.sid !== sid) return emptyPerson(sid);   // dado de uma rodada antiga
    return {
      sid,
      ready: !!x.ready,
      count: x.count == null ? null : Number(x.count),
      added: arr(x.added),
      extra: arr(x.extra),
      swipes: isObj(x.swipes) ? x.swipes : {},
      ranking: x.ranking == null ? null : arr(x.ranking),
    };
  }

  /** Junta a parte comum e a de cada pessoa num objeto só, fácil de usar nas telas. */
  function compose(meta, P) {
    const sid = `${meta.id}:${meta.round}`;
    const base = meta.deck;
    return {
      ...meta,
      sid,
      baseDeck: base,
      deck: base ? uniq(base.concat(P.p1.extra, P.p2.extra)) : null,
      prep: {
        p1: { ready: P.p1.ready, count: P.p1.count, added: P.p1.added },
        p2: { ready: P.p2.ready, count: P.p2.count, added: P.p2.added },
      },
      extra: { p1: P.p1.extra, p2: P.p2.extra },
      swipes: { p1: P.p1.swipes, p2: P.p2.swipes },
      rankings: { p1: P.p1.ranking, p2: P.p2.ranking },
    };
  }

  function pickMeta(s) {
    return {
      id: s.id, cat: s.cat, gen: s.gen, salt: s.salt, round: s.round, seen: s.seen,
      createdAt: s.createdAt, deck: s.baseDeck, requested: s.requested, baseSize: s.baseSize,
      batches: s.batches, lastBatch: s.lastBatch, rankFor: s.rankFor, tieBreak: s.tieBreak,
    };
  }

  /* ---------------------------- Repositório ---------------------------- */
  function createRepository() {
    let A = null;
    const K = {
      settings: 'settings',
      options: (c) => `options:${c}`,
      seeded: (c) => `seeded:${c}`,
      meta: (c) => `session:${c}:meta`,
      person: (c, p) => `session:${c}:${p}`,
      history: (c) => `history:${c}`,
      presence: (p) => `presence:${p}`,
    };
    const catIds = () => CB.DATA.categories.map((c) => c.id);
    const defaultsOf = (c) => CB.DATA.seed(c).map((o, i) => ({ ...o, order: i }));
    const toList = (v) => arr(v).filter((o) => o && o.id)
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0) || String(a.id).localeCompare(String(b.id)));
    const toMap = (list) => {
      const m = {};
      list.forEach((o, i) => { m[o.id] = { ...o, order: o.order == null ? i : o.order }; });
      return m;
    };

    const repo = {
      use(adapter) { A = adapter; },
      get adapter() { return A; },
      uid,

      /**
       * Primeira vez: cria as listas. Depois: só acrescenta opções padrão NOVAS
       * (de versões mais recentes), sem trazer de volta o que vocês removeram.
       */
      async init() {
        for (const c of catIds()) {
          const defaults = defaultsOf(c);
          let stored = await A.get(K.options(c));
          if (stored == null) {
            await A.set(K.options(c), toMap(defaults));
            await A.set(K.seeded(c), defaults.map((o) => o.id));
          } else {
            if (Array.isArray(stored)) {          // formato da 1ª versão (lista)
              stored = toMap(stored.map((o, i) => ({ ...o, order: o.custom ? (o.createdAt || 1e12 + i) : i })));
              await A.set(K.options(c), stored);
            }
            let seeded = await A.get(K.seeded(c));
            if (!Array.isArray(seeded)) seeded = defaults.filter((o) => (o.since || 1) <= 1).map((o) => o.id);
            const known = new Set(arr(seeded));
            const fresh = defaults.filter((o) => !known.has(o.id) && !stored[o.id]);
            if (fresh.length) await A.patch(K.options(c), toMap(fresh));
            const all = uniq([...known, ...defaults.map((o) => o.id)]);
            if (all.length !== known.size) await A.set(K.seeded(c), all);
          }
          // sessão no formato antigo (antes da sincronização): descarta
          const old = await A.get(`session:${c}`);
          if (isObj(old) && old.prep) await A.remove(`session:${c}`);
        }
      },

      /* ---- Configurações compartilhadas (nomes, PINs, lote extra) ---- */
      async getSettings() {
        const saved = (await A.get(K.settings)) || {};
        const d = defaultSettings();
        if (saved.usersVersion !== USERS_VERSION) {
          const s = { ...d, batchSize: saved.batchSize || d.batchSize };
          await A.set(K.settings, s);
          return s;
        }
        return { ...d, ...saved, names: { ...d.names, ...(saved.names || {}) }, pins: { ...d.pins, ...(saved.pins || {}) } };
      },
      async saveSettings(s) {
        const { names, pins, batchSize, usersVersion } = s;
        return A.set(K.settings, { names, pins, batchSize, usersVersion: usersVersion || USERS_VERSION });
      },

      /* ---- Opções (guardadas como mapa id → opção) ---- */
      async getOptions(cat) { return toList(await A.get(K.options(cat))); },
      async saveOptions(cat, list) { return A.set(K.options(cat), toMap(list)); },
      async addOption(cat, data) {
        const opt = {
          id: uid('u'),
          emoji: data.emoji || '✨',
          text: String(data.text || '').trim().slice(0, 80),
          desc: String(data.desc || '').trim().slice(0, 140),
          tag: String(data.tag || '').trim().slice(0, 30),
          heat: Number(data.heat) || 0,
          custom: true,
          addedBy: data.addedBy || null,
          hidden: false,
          createdAt: Date.now(),
          order: Date.now(),
        };
        await A.patch(K.options(cat), { [opt.id]: opt });
        return opt;
      },
      async updateOption(cat, id, patch) {
        const cur = (await repo.getOptions(cat)).find((o) => o.id === id);
        if (!cur) return null;
        const next = { ...cur, ...patch, id };
        await A.patch(K.options(cat), { [id]: next });
        return next;
      },
      async removeOption(cat, id) { await A.patch(K.options(cat), { [id]: null }); },
      /** Volta a lista padrão, mantendo as opções criadas por vocês. */
      async restoreDefaults(cat) {
        const customs = (await repo.getOptions(cat)).filter((o) => o.custom);
        await A.set(K.options(cat), toMap(defaultsOf(cat).concat(customs)));
      },

      /* ---- Sessões ---- */
      async getSession(cat) {
        const meta = await A.get(K.meta(cat));
        if (!isObj(meta) || !meta.id) return null;
        const m = normMeta(meta);
        const sid = `${m.id}:${m.round}`;
        const P = {
          p1: normPerson(await A.get(K.person(cat, 'p1')), sid),
          p2: normPerson(await A.get(K.person(cat, 'p2')), sid),
        };
        return compose(m, P);
      },
      async createSession(cat) {
        const meta = newMeta(cat, 1);
        await A.set(K.meta(cat), meta);
        return repo.getSession(cat);
      },
      async saveMeta(cat, s) { return A.set(K.meta(cat), pickMeta(s)); },
      async savePerson(cat, s, p) {
        return A.set(K.person(cat, p), {
          sid: s.sid,
          ready: !!s.prep[p].ready,
          count: s.prep[p].count == null ? null : s.prep[p].count,
          added: s.prep[p].added,
          extra: s.extra[p],
          swipes: s.swipes[p],
          ranking: s.rankings[p] || null,
        });
      },
      /** Refazer do zero: novas escolhas, todas as opções liberadas (histórico fica). */
      async resetSession(cat) {
        const old = await A.get(K.meta(cat));
        const gen = ((isObj(old) && Number(old.gen)) || 1) + 1;
        await A.remove(K.person(cat, 'p1'));
        await A.remove(K.person(cat, 'p2'));
        await A.set(K.meta(cat), newMeta(cat, gen));
      },
      /** Nova rodada: guarda o que já apareceu para não repetir. */
      async newRound(cat, s) {
        const m = pickMeta(s);
        m.seen = uniq(arr(m.seen).concat(s.deck || []));
        m.round = (Number(m.round) || 1) + 1;
        Object.assign(m, { deck: null, requested: null, baseSize: null, batches: 0, lastBatch: null, rankFor: null, tieBreak: null });
        await A.remove(K.person(cat, 'p1'));
        await A.remove(K.person(cat, 'p2'));
        await A.set(K.meta(cat), m);
      },
      async resetAllSessions() {
        for (const c of catIds()) if (await A.get(K.meta(c))) await repo.resetSession(c);
      },

      /* ---- Quem já entrou neste espaço (para avisar se os celulares estão em espaços diferentes) ---- */
      async markPresence(p) { if (A) await A.set(K.presence(p), Date.now()); },
      async hasPresence(p) { return (await A.get(K.presence(p))) != null; },

      /* ---- Histórico de rodadas salvas ---- */
      async getHistory(cat) {
        return arr(await A.get(K.history(cat))).filter((e) => e && e.id)
          .map((e) => ({ ...e, items: arr(e.items) }))
          .sort((a, b) => (b.at || 0) - (a.at || 0));
      },
      async addHistory(cat, entry) { await A.patch(K.history(cat), { [entry.id]: entry }); },
      async clearHistory(cat) { await A.remove(K.history(cat)); },
      async clearAllHistory() { for (const c of catIds()) await A.remove(K.history(c)); },

      /** Apaga tudo (opções, sessões, histórico, nomes e PINs) e recria o padrão. */
      async resetEverything() {
        await A.clear();
        await repo.init();
      },

      /* ---- Backup (só opções e nomes; nunca escolhas, histórico ou PINs) ---- */
      async exportData() {
        const s = await repo.getSettings();
        const options = {};
        for (const c of catIds()) options[c] = await repo.getOptions(c);
        return {
          app: 'combinou', format: 2, exportedAt: new Date().toISOString(),
          settings: { names: s.names, batchSize: s.batchSize },
          options,
        };
      },
      async importData(obj) {
        if (!obj || obj.app !== 'combinou' || !isObj(obj.options)) throw new Error('Arquivo inválido');
        for (const c of catIds()) {
          const list = arr(obj.options[c]);
          if (!list.length) continue;
          const clean = list.filter((o) => o && o.id && o.text).map((o, i) => ({
            id: String(o.id).replace(/[.#$/[\]]/g, '-'), emoji: String(o.emoji || '✨'), text: String(o.text),
            desc: String(o.desc || ''), tag: String(o.tag || ''), heat: Number(o.heat) || 0,
            custom: !!o.custom, addedBy: o.addedBy || null, hidden: !!o.hidden,
            order: o.order == null ? i : Number(o.order),
          }));
          await repo.saveOptions(c, clean);
        }
        if (isObj(obj.settings)) {
          const s = await repo.getSettings();
          if (isObj(obj.settings.names)) s.names = { ...s.names, ...obj.settings.names };
          if (obj.settings.batchSize) s.batchSize = Number(obj.settings.batchSize) || s.batchSize;
          await repo.saveSettings(s);
        }
      },

      watch(prefix, cb) { return A ? A.watch(prefix, cb) : () => {}; },
    };
    return repo;
  }

  CB.createLocalAdapter = createLocalAdapter;
  CB.createFirebaseAdapter = createFirebaseAdapter;
  CB.db = createRepository();
  CB.storageUtil = { uniq, arr, clone, isObj };
})(window.CB = window.CB || {});
