/* =========================================================================
   Combinou — telas e fluxo
   início → "Quem é você?" (PIN) → (+18) → lobby da categoria → preparar | swipe | ordenar
   Cada um pode usar o próprio celular (modo sincronizado) ou passar o celular.
   ========================================================================= */
(function (CB) {
  'use strict';

  const { logic, ui, fx } = CB;
  const db = CB.db;
  const esc = ui.esc;
  const { uniq } = CB.storageUtil;
  const PEOPLE = ['p1', 'p2'];
  const CATS = CB.DATA.categories;
  const catById = (id) => CATS.find((c) => c.id === id);
  const other = (p) => (p === 'p1' ? 'p2' : 'p1');
  const fmt = (n) => String(n).replace('.', ',');
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const plural = (n, one, many) => (n === 1 ? one : many);
  const CFG = window.COMBINOU_CONFIG || {};

  /* ----------------------- Preferências do aparelho ----------------------- */
  const safe = (store) => ({
    get(k) { try { return window[store].getItem(k); } catch (e) { return null; } },
    set(k, v) { try { window[store].setItem(k, v); } catch (e) { /* ok */ } },
    del(k) { try { window[store].removeItem(k); } catch (e) { /* ok */ } },
  });
  const device = safe('localStorage');   // código do casal e tema
  const tab = safe('sessionStorage');    // quem está usando (até fechar o app)
  const KEY = { code: 'combinou:code', theme: 'combinou:theme', me: 'combinou:me' };

  const state = {
    settings: null,
    view: 'boot',
    params: {},
    me: null,             // 'p1' | 'p2' | null — quem está usando este aparelho
    adminOk: false,
    picanteOk: false,     // confirmação +18 vale até voltar para o início
    guard: false,         // controle do botão "voltar" do celular
    celebrated: new Set(),
    adminShowAdult: false,
    cleanups: [],
    remote: !!CFG.firebaseUrl,
    sync: 'local',
  };
  const appEl = document.getElementById('app');
  let renderToken = 0;

  const name = (p) => (state.settings.names[p] || (p === 'p1' ? 'Pessoa 1' : 'Pessoa 2'));
  const initial = (p) => esc(String(name(p)).trim().charAt(0).toUpperCase() || '?');
  const avatar = (p, cls = '') => `<span class="av av-${p} ${cls}">${initial(p)}</span>`;

  function setMe(p) {
    state.me = p || null;
    if (p) { tab.set(KEY.me, p); db.markPresence(p); } else tab.del(KEY.me);
  }

  let logoN = 0;
  function logo(cls = 'logo') {
    const id = `lg${++logoN}`;
    return `<svg class="${cls}" viewBox="0 0 48 48" aria-hidden="true">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#FF7A9A"/><stop offset="1" stop-color="#B57BFF"/></linearGradient></defs>
      <rect x="5" y="9" width="23" height="31" rx="6" transform="rotate(-12 16.5 24.5)" fill="url(#${id})" opacity=".5"/>
      <rect x="18" y="7" width="23" height="31" rx="6" transform="rotate(9 29.5 22.5)" fill="url(#${id})"/>
      <path d="M29.6 30.2c-.35 0-.7-.12-.98-.36-2.7-2.25-5.02-4.12-5.02-6.66 0-1.8 1.33-3.2 3.03-3.2 1.15 0 2.2.62 2.97 1.62.77-1 1.82-1.62 2.97-1.62 1.7 0 3.03 1.4 3.03 3.2 0 2.54-2.32 4.41-5.02 6.66-.28.24-.63.36-.98.36z" fill="#fff"/>
    </svg>`;
  }

  /* =======================================================================
     Navegação (o "voltar" do celular sobe um nível e nunca reabre
     uma tela protegida)
     ======================================================================= */
  const PARENT = {
    gate: () => ({ view: 'home', params: {} }),
    admin: () => ({ view: 'home', params: {} }),
    lobby: () => ({ view: 'home', params: {} }),
    prep: (p) => ({ view: 'lobby', params: { cat: p.cat } }),
    swipe: (p) => ({ view: 'lobby', params: { cat: p.cat } }),
    rank: (p) => ({ view: 'lobby', params: { cat: p.cat } }),
  };

  function go(view, params = {}, opts = {}) {
    state.view = view;
    state.params = params;
    try {
      if (view === 'home' || view === 'connect') {
        // não usa history.back(): ele é assíncrono e atropelava quem abria outra categoria logo em seguida
        history.replaceState({ view: 'home', params: {} }, '');
      } else if (!state.guard) {
        history.pushState({ view, params }, '');
        state.guard = true;
      }
    } catch (e) { /* navegação sem histórico (ex.: iframe) */ }
    return render(opts);
  }

  window.addEventListener('popstate', () => {
    state.guard = false;
    document.querySelectorAll('.overlay').forEach((o) => o.remove());
    document.body.classList.remove('has-overlay');
    const parentFn = PARENT[state.view];
    if (!parentFn) return;
    const parent = parentFn(state.params);
    go(parent.view, parent.params);
  });

  async function render(opts = {}) {
    const token = ++renderToken;
    const { view, params } = state;
    if (view !== 'admin') state.adminOk = false;
    const fn = VIEWS[view] || VIEWS.home;
    const out = await fn(params);
    if (token !== renderToken || !out) return;

    state.cleanups.forEach((f) => { try { f(); } catch (e) { /* ok */ } });
    state.cleanups = [];

    const scrollY = window.scrollY;
    const catViews = ['gate', 'lobby', 'prep', 'swipe', 'rank'];
    document.body.dataset.cat = params.cat && catViews.includes(view) ? params.cat : '';
    document.body.dataset.view = view;
    applyTheme();

    appEl.innerHTML = `<main class="screen screen-${view}">${out.html}</main>`;
    const root = appEl.firstElementChild;
    if (out.actions) bindActions(root, out.actions);
    if (out.mount) out.mount(root);
    paintSync();
    if (opts.keepScroll || opts.quiet) window.scrollTo(0, scrollY);
    else { window.scrollTo(0, 0); fx.screenIn(root); }
  }

  function bindActions(root, actions) {
    root.addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]');
      if (!el || !root.contains(el) || el.disabled) return;
      const fn = actions[el.dataset.act];
      if (fn) { e.preventDefault(); fn(el, e); }
    });
  }

  function onCleanup(fn) { state.cleanups.push(fn); }

  /** Atualiza a tela sozinha quando o outro celular muda algo. */
  function liveRefresh(prefixes) {
    let t = null;
    const attempt = () => {
      // não atrapalha quem está digitando um PIN ou com uma janela aberta
      if (document.querySelector('.overlay')) { t = setTimeout(attempt, 1200); return; }
      render({ quiet: true });
    };
    const offs = prefixes.map((px) => db.watch(px, () => { clearTimeout(t); t = setTimeout(attempt, 250); }));
    onCleanup(() => { clearTimeout(t); offs.forEach((f) => f()); });
  }

  function theme() { return device.get(KEY.theme) === 'light' ? 'light' : 'dark'; }
  function applyTheme() {
    document.documentElement.dataset.theme = theme();
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#0E0A13');
  }

  const SYNC_LABEL = { online: 'Sincronizado', offline: 'Sem conexão', connecting: 'Conectando…', denied: 'Acesso negado' };
  function paintSync() {
    document.querySelectorAll('.sync').forEach((el) => {
      el.dataset.status = state.sync;
      el.hidden = !state.remote;
      el.querySelector('span').textContent = SYNC_LABEL[state.sync] || '';
    });
  }
  const syncPill = () => '<span class="sync" hidden><i aria-hidden="true"></i><span></span></span>';

  async function saveSettings() { await db.saveSettings(state.settings); }

  /* =======================================================================
     Quem é você? (login com PIN)
     ======================================================================= */
  /** Pede o PIN. Se ainda não existe (primeiro acesso), a pessoa cria o dela. */
  async function askPin(who) {
    const admin = who === 'admin';
    const face = admin ? '⚙️' : avatar(who, 'av-lg');
    state.settings = await db.getSettings();
    const expected = state.settings.pins[who];
    if (expected) {
      return ui.pin({
        title: admin ? 'PIN do admin' : `${name(who)}, digite seu PIN`,
        subtitle: admin ? 'Para editar opções, PINs e dados.' : 'Só você deve ver as próximas telas 👀',
        expected,
        avatar: face,
      });
    }
    const v = await ui.pin({
      mode: 'create',
      title: admin ? 'Crie o PIN do admin' : `${name(who)}, crie seu PIN`,
      subtitle: 'Primeiro acesso. Quatro números, digitados duas vezes.',
      avatar: face,
    });
    if (!v) return false;
    const now = await db.getSettings();   // relê: o outro celular pode ter criado um PIN agora
    if (now.pins[who]) { ui.toast('Esse PIN acabou de ser criado no outro celular', { icon: '🔑' }); return false; }
    if (Object.values(now.pins).includes(v)) { ui.toast('Esse PIN já é de outra pessoa. Escolha outro.', { icon: '🙃' }); return false; }
    now.pins[who] = v;
    state.settings = now;
    await saveSettings();
    return true;
  }
  const askAdminPin = () => askPin('admin');

  /** Mostra "Quem é você?" e faz o login. Devolve 'p1', 'p2' ou null. "Outros" abre o admin. */
  async function chooseUser(title = 'Quem é você?') {
    const pick = await ui.modal({
      title,
      body: `
        <div class="who-list">
          ${PEOPLE.map((p) => `<button type="button" class="who" data-who="${p}">${avatar(p, 'av-lg')}<span class="who-name">${esc(name(p))}</span></button>`).join('')}
          <button type="button" class="who who-other" data-who="admin"><span class="av av-admin av-lg">⚙️</span><span class="who-name">Outros</span></button>
        </div>`,
      actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }],
      onMount(sheet, close) {
        sheet.querySelectorAll('[data-who]').forEach((b) => b.addEventListener('click', () => close(b.dataset.who)));
      },
    });
    if (!pick) return null;
    if (pick === 'admin') {
      if (await askAdminPin()) { state.adminOk = true; go('admin', { tab: 'options', cat: 'comida' }); }
      return null;
    }
    if (await askPin(pick)) {
      setMe(pick);
      ui.toast(`Oi, ${name(pick)}!`, { icon: '👋' });
      return pick;
    }
    return null;
  }

  async function ensureMe() { return state.me || chooseUser(); }

  async function meMenu() {
    if (!state.me) { if (await chooseUser()) render({ quiet: true }); return; }
    const q = other(state.me);
    const v = await ui.modal({
      title: `Você está como ${esc(name(state.me))}`,
      body: '<p>Usando um celular só? Troque de pessoa. Terminou? Saia para ninguém mexer nas suas escolhas.</p>'
        + (db.adapter.code ? `<p class="small">Espaço do casal: <b>…${esc(db.adapter.code.slice(-4))}</b><br>Este final precisa ser igual nos dois celulares.</p>` : ''),
      actions: [
        { label: `Trocar para ${name(q)}`, value: 'switch', kind: 'primary' },
        { label: 'Sair', value: 'logout', kind: 'ghost' },
        { label: 'Cancelar', value: null, kind: 'ghost' },
      ],
    });
    if (v === 'switch') {
      if (await askPin(q)) { setMe(q); ui.toast(`Agora é ${name(q)}`, { icon: '🔁' }); render({ quiet: true }); }
    }
    if (v === 'logout') { setMe(null); ui.toast('Você saiu', { icon: '🔒' }); go('home'); }
  }

  /* =======================================================================
     Sessão
     ======================================================================= */
  async function optionsOf(cat) {
    const list = await db.getOptions(cat);
    return { list, map: new Map(list.map((o) => [o.id, o])) };
  }
  /** Opções que ainda podem aparecer: visíveis e não vistas nas rodadas salvas. */
  function availableIds(list, s) {
    const seen = new Set((s && s.seen) || []);
    return list.filter((o) => !o.hidden && !seen.has(o.id)).map((o) => o.id);
  }
  const recompose = (s) => { s.deck = s.baseDeck ? uniq(s.baseDeck.concat(s.extra.p1, s.extra.p2)) : null; };

  /** Carrega (ou cria) a sessão e tira referências a opções apagadas no admin. */
  async function loadSession(cat) {
    let s = await db.getSession(cat);
    if (!s) s = await db.createSession(cat);
    const { map } = await optionsOf(cat);
    for (const p of PEOPLE) {
      s.prep[p].added = s.prep[p].added.filter((id) => map.has(id));
      s.extra[p] = s.extra[p].filter((id) => map.has(id));
    }
    if (s.baseDeck && s.baseDeck.some((id) => !map.has(id))) {
      s.baseDeck = s.baseDeck.filter((id) => map.has(id));
      await db.saveMeta(cat, s);
    }
    recompose(s);
    return s;
  }

  /** Monta o baralho. O sorteio usa uma semente da sessão: os dois celulares chegam ao mesmo resultado. */
  async function buildDeckFor(cat, s) {
    const { list } = await optionsOf(cat);
    const pool = availableIds(list, s);
    const customs = uniq([...s.prep.p1.added, ...s.prep.p2.added]);
    const def = Math.min(15, pool.length);
    const c1 = Math.min(s.prep.p1.count == null ? def : s.prep.p1.count, pool.length);
    const c2 = Math.min(s.prep.p2.count == null ? def : s.prep.p2.count, pool.length);
    s.requested = logic.sessionTotal(c1, c2);
    s.baseDeck = logic.buildDeck(pool.concat(customs), customs, s.requested, logic.rng(`${s.id}|${s.salt}|${s.round}|deck`));
    s.baseSize = s.baseDeck.length;
    recompose(s);
    await db.saveMeta(cat, s);
  }

  async function addBatch(cat, s, reason) {
    const { list } = await optionsOf(cat);
    const rnd = logic.rng(`${s.id}|${s.salt}|${s.round}|batch${s.batches}`);
    const ids = logic.nextBatch(availableIds(list, s), s.deck || [], state.settings.batchSize, rnd);
    if (!ids.length) return 0;
    s.baseDeck = (s.baseDeck || []).concat(ids);
    s.batches = (s.batches || 0) + 1;
    s.lastBatch = { n: ids.length, reason };
    s.tieBreak = null;
    recompose(s);
    await db.saveMeta(cat, s);
    return ids.length;
  }

  /** Decide em que etapa a sessão está (e avança quando dá). */
  async function resolveStage(cat, s) {
    if (!s.baseDeck) {
      if (s.prep.p1.ready && s.prep.p2.ready) await buildDeckFor(cat, s);
      else return 'prep';
    }
    if (!s.deck.length) {
      const n = await addBatch(cat, s, 'empty');
      if (!n) return 'exhausted';
    }
    if (!logic.isDone(s, 'p1') || !logic.isDone(s, 'p2')) return 'swipe';
    const m = logic.matches(s);
    if (!m.length) {
      const n = await addBatch(cat, s, 'nomatch');
      return n ? 'swipe' : 'exhausted';
    }
    if (s.rankFor !== m.join(',')) return 'matches';
    if (m.length === 1) return 'final';
    if (!logic.validRanking(s.rankings.p1, m) || !logic.validRanking(s.rankings.p2, m)) return 'rank';
    return 'final';
  }

  /** Rótulo curto para a tela inicial (sem efeitos colaterais). */
  function statusLabel(s) {
    if (!s) return '';
    const r = s.round > 1 ? `Rodada ${s.round} · ` : '';
    if (!s.baseDeck) {
      const n = PEOPLE.filter((p) => s.prep[p].ready).length;
      return r + (n ? `Preparando · ${n}/2` : 'Sessão aberta');
    }
    if (!logic.isDone(s, 'p1') || !logic.isDone(s, 'p2')) return r + 'Swipe em andamento';
    const m = logic.matches(s);
    if (!m.length) return r + 'Buscando match…';
    if (s.rankFor !== m.join(',')) return r + `${m.length} ${plural(m.length, 'match', 'matches')} 💘`;
    if (m.length > 1 && (!logic.validRanking(s.rankings.p1, m) || !logic.validRanking(s.rankings.p2, m))) return r + 'Ordenando…';
    return r + 'Resultado pronto 🏆';
  }

  async function moreOptions(cat) {
    const s = await loadSession(cat);
    const n = await addBatch(cat, s, 'more');
    if (n) {
      ui.toast(`+${n} cartões liberados`, { icon: '➕' });
      return render();
    }
    const ok = await ui.confirm('Acabaram os cartões 😅', 'Vocês já viram todas as opções disponíveis. Quer adicionar opções suas? Elas entram direto no jogo.', { ok: 'Adicionar opções' });
    if (ok) go('prep', { cat, p: state.me, mode: 'extra' });
  }

  /** Final da partida: salvar a rodada (só opções novas depois) ou refazer do zero. */
  async function playAgain(cat, s, res, map) {
    const { list } = await optionsOf(cat);
    const seenNext = new Set((s.seen || []).concat(s.deck || []));
    const left = list.filter((o) => !o.hidden && !seenNext.has(o.id)).length;
    const nm = res.rows.length;
    const v = await ui.modal({
      title: 'Jogar de novo',
      body: `
        <div class="choice-list">
          <button type="button" class="choice" data-v="save">
            <span class="choice-ic" aria-hidden="true">💾</span>
            <span><b>Salvar e nova rodada</b>
            <small>${nm === 1 ? 'O match fica salvo' : `Os ${nm} matches ficam salvos`} no histórico de hoje. A próxima rodada só mostra opções que vocês ainda não viram — <b>restam ${left}</b>. Vocês escolhem de novo quantos cartões querem${left ? ` (máximo ${left})` : ''}.</small></span>
          </button>
          <button type="button" class="choice" data-v="reset">
            <span class="choice-ic" aria-hidden="true">↺</span>
            <span><b>Refazer do zero</b>
            <small>Apaga as escolhas desta sessão e libera todas as opções de novo. O histórico salvo continua.</small></span>
          </button>
        </div>`,
      actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }],
      onMount(sheet, close) { sheet.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => close(b.dataset.v))); },
    });
    if (v === 'save') {
      await db.addHistory(cat, {
        id: `${s.id}-r${s.round}`,
        at: Date.now(),
        round: s.round,
        cards: s.deck.length,
        overall: res.overall,
        items: res.rows.map((r) => {
          const o = map.get(r.id) || {};
          return { id: r.id, emoji: o.emoji || '✨', text: o.text || '', compat: r.compat, r1: r.r1, r2: r.r2 };
        }),
      });
      await db.newRound(cat, await loadSession(cat));
      ui.toast(left ? 'Rodada salva! A próxima só tem opções novas' : 'Rodada salva! Adicionem opções novas para continuar', { icon: '💾', ms: 3200 });
      render();
    }
    if (v === 'reset') {
      await db.resetSession(cat);
      ui.toast('Tudo liberado de novo. Bora!', { icon: '↺' });
      render();
    }
  }

  /* =======================================================================
     Pedaços de interface reutilizáveis
     ======================================================================= */
  function authorLabel(o, C) {
    if (!o.custom) return '';
    if (C.adult || !o.addedBy) return 'Sugestão de vocês';
    return `Sugestão de ${name(o.addedBy)}`;
  }

  function cardHTML(o, C) {
    const author = authorLabel(o, C);
    const heat = C.adult && o.heat
      ? `<span class="heat" title="Intensidade ${o.heat} de 3" aria-label="Intensidade ${o.heat} de 3">${[1, 2, 3].map((i) => `<i class="${i <= o.heat ? 'on' : ''}"></i>`).join('')}</span>`
      : '';
    return `
      <div class="card-inner">
        <div class="card-top">${o.tag ? `<span class="chip">${esc(o.tag)}</span>` : '<span></span>'}${heat}</div>
        <div class="card-art"><span class="art-ring"></span><span class="art-emoji">${esc(o.emoji)}</span></div>
        <div class="card-body">
          ${author ? `<span class="chip chip-custom">✨ ${esc(author)}</span>` : ''}
          <h2 class="card-title">${esc(o.text)}</h2>
          ${o.desc ? `<p class="card-desc">${esc(o.desc)}</p>` : ''}
        </div>
      </div>`;
  }

  /** Cartão da pessoa logada (é um botão) e do parceiro (só status). */
  function youTile({ to = '', mode = '', status = '', done = false, disabled = false, progress = null }) {
    const p = state.me;
    return `
      <button type="button" class="person is-me ${done ? 'is-done' : ''}" data-act="go" data-to="${to}" data-mode="${mode}" ${disabled ? 'disabled' : ''}>
        ${avatar(p)}
        <span class="person-main">
          <span class="person-name">${esc(name(p))} <i class="you-badge">você</i></span>
          <span class="person-status">${status}</span>
          ${progress != null ? `<span class="bar"><i style="--w:${progress}%"></i></span>` : ''}
        </span>
        <span class="person-cta" aria-hidden="true">${done ? '✓' : '→'}</span>
      </button>`;
  }
  function partnerTile({ status = '', done = false, progress = null }) {
    const q = other(state.me);
    return `
      <div class="person is-partner ${done ? 'is-done' : ''}">
        ${avatar(q)}
        <span class="person-main">
          <span class="person-name">${esc(name(q))}</span>
          <span class="person-status">${status}</span>
          ${progress != null ? `<span class="bar"><i style="--w:${progress}%"></i></span>` : ''}
        </span>
        <span class="person-cta" aria-hidden="true">${done ? '✓' : '⏳'}</span>
      </div>`;
  }
  const people = (you, partner) => `
    <div class="people">${youTile(you)}${partnerTile(partner)}</div>
    <button type="button" class="link-btn link-small" data-act="switch">Num celular só? Trocar para ${esc(name(other(state.me)))}</button>`;

  function topbar({ left = '', title = '', right = '<span class="icon-spacer"></span>' }) {
    return `<header class="topbar">${left}<div class="topbar-title">${title}</div>${right}</header>`;
  }
  const meButton = () => (state.me
    ? `<button class="icon-btn me-btn" data-act="me" aria-label="Você está como ${esc(name(state.me))}">${avatar(state.me, 'av-sm')}</button>`
    : '<button class="icon-btn" data-act="me" aria-label="Entrar">👤</button>');

  function matchItem(o, C) {
    if (!o) return '';
    return `<li class="match-item reveal">
      <span class="m-emoji">${esc(o.emoji)}</span>
      <b>${esc(o.text)}</b>
      ${o.desc ? `<small>${esc(o.desc)}</small>` : ''}
      ${o.custom ? `<span class="m-custom">✨ ${esc(authorLabel(o, C))}</span>` : ''}
    </li>`;
  }

  const STEPS = [['prep', 'Preparar'], ['swipe', 'Swipe'], ['matches', 'Matches'], ['rank', 'Ordem'], ['final', 'Resultado']];
  function stepper(stage) {
    const at = stage === 'exhausted' ? 1 : STEPS.findIndex(([k]) => k === stage);
    return `<ol class="stepper reveal" aria-label="Etapas">${STEPS.map(([, label], i) =>
      `<li class="${i < at ? 'done' : ''} ${i === at ? 'now' : ''}" ${i === at ? 'aria-current="step"' : ''}>${label}</li>`).join('')}</ol>`;
  }

  function dateLabel(ts) {
    const d = new Date(ts);
    const today = new Date();
    const y = new Date(); y.setDate(today.getDate() - 1);
    const same = (a, b) => a.toDateString() === b.toDateString();
    const hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (same(d, today)) return `Hoje, ${hm}`;
    if (same(d, y)) return `Ontem, ${hm}`;
    return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ${hm}`;
  }

  function historyPanel(entries) {
    if (!entries.length) return '';
    return `
      <section class="panel history reveal">
        <h2 class="panel-title">📅 Rodadas salvas</h2>
        <ul class="hist-list">
          ${entries.slice(0, 12).map((e) => {
            const fav = e.items[0];
            return `<li><details>
              <summary>
                <span class="h-when">${esc(dateLabel(e.at))} · Rodada ${e.round}</span>
                <span class="h-fav">${fav ? `${esc(fav.emoji)} ${esc(fav.text)}` : '—'}</span>
                <span class="h-meta">${e.items.length} ${plural(e.items.length, 'match', 'matches')} · ${e.overall}% de sintonia</span>
              </summary>
              <ol class="h-items">${e.items.map((it) => `<li><span>${esc(it.emoji)} ${esc(it.text)}</span><b>${it.compat}%</b></li>`).join('')}</ol>
            </details></li>`;
          }).join('')}
        </ul>
      </section>`;
  }

  /* =======================================================================
     TELAS
     ======================================================================= */
  const VIEWS = {};

  /* --------------------- Conectar este celular (nuvem) --------------------- */
  VIEWS.connect = async () => ({
    html: `
      <section class="setup-hero reveal">
        ${logo('logo logo-xl')}
        <h1 class="display">Combinou</h1>
        <p class="lead">Vamos ligar este celular ao espaço de vocês dois.</p>
      </section>
      <section class="panel reveal">
        <h2 class="panel-title">Primeira vez?</h2>
        <p class="muted small"><b>Só um de vocês cria.</b> Depois é só mandar o link para o outro celular — ele abre uma vez e pronto. Se os dois criarem, cada um fica num espaço separado.</p>
        <button class="btn btn-primary btn-block" data-act="create">Criar espaço do casal</button>
      </section>
      <form class="panel reveal" id="join-form" autocomplete="off">
        <h2 class="panel-title">Já criaram?</h2>
        <p class="muted small">Abra o link que o outro mandou — ou cole aqui o link inteiro (ou o código). No iPhone, o app da Tela de Início pede isso uma vez, mesmo que o Safari já esteja conectado.</p>
        <input name="code" placeholder="Link ou código do casal" autocapitalize="off" spellcheck="false" aria-label="Código do casal">
        <button class="btn btn-ghost btn-block" type="submit">Entrar</button>
      </form>`,
    actions: {
      create: async () => {
        device.set(KEY.code, randomCode());
        if (await startRemote()) {
          await afterConnect();
          shareLink(true);
        }
      },
    },
    mount(root) {
      root.querySelector('#join-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = e.target.code.value.trim().replace(/^.*[#&]c=/, '');
        if (!/^[A-Za-z0-9_-]{20,}$/.test(code)) { ui.toast('Código inválido. Ele tem pelo menos 20 letras e números.', { icon: '⚠️' }); return; }
        device.set(KEY.code, code);
        if (await startRemote()) await afterConnect();
      });
    },
  });

  /* ------------------------------ Início ------------------------------ */
  VIEWS.home = async () => {
    state.picanteOk = false;
    const sessions = await Promise.all(CATS.map((c) => db.getSession(c.id)));
    const dark = theme() !== 'light';
    return {
      html: `
        <header class="topbar reveal">
          <div class="brand">${logo()}<span>Combinou</span></div>
          <div class="topbar-actions">
            <button class="icon-btn" data-act="help" aria-label="Como funciona">?</button>
            <button class="icon-btn" data-act="theme" aria-label="${dark ? 'Usar tema claro' : 'Usar tema escuro'}">${dark ? '☀️' : '🌙'}</button>
            ${meButton()}
          </div>
        </header>
        <section class="home-hero reveal">
          <p class="eyebrow">${state.me ? `Oi, ${esc(name(state.me))} 💞` : `${esc(name('p1'))} &amp; ${esc(name('p2'))} 💞`} ${syncPill()}</p>
          <h1 class="display">O que vamos decidir hoje?</h1>
        </section>
        <section class="cat-grid">
          ${CATS.map((c, i) => {
            const st = statusLabel(sessions[i]);
            return `<button type="button" class="cat-card cat-${c.id} reveal" data-act="cat" data-cat="${c.id}">
              <span class="cat-emoji" aria-hidden="true">${c.emoji}</span>
              ${st ? `<span class="cat-status">${esc(st)}</span>` : ''}
              <span class="cat-name">${c.name}${c.adult ? '<span class="badge-18">+18</span>' : ''}</span>
              <span class="cat-sub">${c.subtitle ? `<b>${c.subtitle}</b> · ` : ''}${c.blurb}</span>
            </button>`;
          }).join('')}
        </section>
        <p class="home-foot reveal">Arraste ➜ <b>gostei</b> · ⬅ <b>passo</b>. Só aparece o que os dois curtiram.</p>`,
      actions: {
        cat: async (el) => {
          const c = catById(el.dataset.cat);
          if (!(await ensureMe())) return;
          go(c.adult ? 'gate' : 'lobby', { cat: c.id });
        },
        theme: () => {
          device.set(KEY.theme, theme() === 'light' ? 'dark' : 'light');
          render({ quiet: true });
        },
        me: () => meMenu(),
        help: () => ui.modal({
          title: 'Como funciona',
          body: `<ol class="how">
            <li><b>Escolham uma categoria</b> e digam quem são (cada um com o seu PIN). “Outros” abre o admin.</li>
            <li>Cada um pode <b>adicionar opções</b> e diz <b>quantos cartões</b> quer ver. O total é a média dos dois, arredondada para cima.</li>
            <li>Cada um faz swipe nos <b>mesmos cartões</b> — no próprio celular ou passando o celular: ➜ gostei, ⬅ passo.</li>
            <li><b>Match</b> = os dois deram gostei. Sem match? O app libera mais cartões.</li>
            <li>Cada um <b>ordena os matches</b> e o app mostra a favorita e a compatibilidade.</li>
            <li>No fim, <b>Jogar de novo</b>: salvar a rodada e ver só opções novas, ou refazer do zero.</li>
          </ol>
          <p class="muted small">Ninguém vê o que o outro passou. ${state.remote ? 'Os dados ficam no espaço do casal, sincronizados entre os celulares.' : 'Os dados ficam só neste aparelho.'}</p>`,
          actions: [{ label: 'Entendi', value: true, kind: 'primary' }],
        }),
      },
      mount() { liveRefresh(['session', 'settings']); },
    };
  };

  /* --------------------------- Confirmação +18 --------------------------- */
  VIEWS.gate = async ({ cat }) => {
    const C = catById(cat);
    if (!state.me) { go('home'); return null; }
    return {
      html: `
        ${topbar({ left: '<button class="icon-btn" data-act="back" aria-label="Voltar">‹</button>', title: `${C.emoji} ${C.name}` })}
        <section class="gate">
          <div class="gate-emblem reveal" aria-hidden="true"><span>18+</span></div>
          <p class="eyebrow reveal">Somente para maiores de 18 anos</p>
          <h1 class="display reveal">Antes de abrir</h1>
          <ul class="gate-rules reveal">
            <li><b>Só entre adultos que consentem.</b> Nada aqui é obrigação.</li>
            <li><b>Privacidade:</b> o app mostra apenas o que os dois curtiram. O que alguém passou nunca é revelado.</li>
            <li><b>Match é um convite para conversar</b>, não um compromisso.</li>
            <li><b>Combinem uma palavra de segurança.</b> Qualquer um pode parar a qualquer momento.</li>
            <li><b>Com outras pessoas:</b> todo mundo maior e de acordo, camisinha, exames em dia e regras combinadas antes. Ciúme se conversa antes, não depois.</li>
          </ul>
          <label class="check reveal"><input type="checkbox" id="g-age"><span>Nós dois temos <b>18 anos ou mais</b>.</span></label>
          <label class="check reveal"><input type="checkbox" id="g-ok"><span>Nós dois <b>concordamos em jogar</b>.</span></label>
          <div class="stack-actions reveal">
            <button class="btn btn-primary btn-block" data-act="enter" id="g-enter" disabled>Entrar</button>
            <button class="btn btn-ghost btn-block" data-act="back">Agora não</button>
          </div>
        </section>`,
      actions: {
        back: () => go('home'),
        enter: () => { state.picanteOk = true; go('lobby', { cat }); },
      },
      mount(root) {
        const a = root.querySelector('#g-age'), b = root.querySelector('#g-ok'), btn = root.querySelector('#g-enter');
        const upd = () => { btn.disabled = !(a.checked && b.checked); };
        a.addEventListener('change', upd); b.addEventListener('change', upd);
      },
    };
  };

  /* -------------------------- Lobby da categoria -------------------------- */
  VIEWS.lobby = async ({ cat }) => {
    const C = catById(cat);
    if (!C) { go('home'); return null; }
    if (!state.me) { go('home'); return null; }
    if (C.adult && !state.picanteOk) { go('gate', { cat }); return null; }

    const me = state.me, q = other(me);
    const s = await loadSession(cat);
    const stage = await resolveStage(cat, s);
    const { list, map } = await optionsOf(cat);
    const avail = availableIds(list, s).length;
    const hist = await db.getHistory(cat);

    let body = '';
    let after = null;
    const roundChip = s.round > 1
      ? `<div class="round-chip reveal">🔁 Rodada ${s.round} · <b>${avail}</b> ${plural(avail, 'opção nova', 'opções novas')} · ${s.seen.length} já ${plural(s.seen.length, 'vista', 'vistas')}</div>`
      : '';

    if (stage === 'prep') {
      const mine = s.prep[me].ready, theirs = s.prep[q].ready;
      const picked = s.prep[me].count;
      const missing = state.remote && !theirs && !(await db.hasPresence(q));
      body = `
        ${roundChip}
        ${missing ? `<div class="notice reveal" role="status">
          📡 <b>${esc(name(q))}</b> ainda não entrou neste espaço. Se o outro celular já está jogando, ele ficou em <b>outro espaço</b>. Mande este link e abram o app por ele.
          <button type="button" class="btn btn-ghost btn-block notice-btn" data-act="share">📤 Enviar link</button>
        </div>` : ''}
        <section class="panel reveal">
          <h2 class="panel-title"><span class="step-n">1</span>Preparar a sessão</h2>
          <p class="muted">Cada um pode adicionar <b>${C.addWhat}</b> e escolhe <b>quantos cartões</b> quer ver.${theirs && !mine ? ` <b>${esc(name(q))} já escolheu — falta você!</b>` : ''}</p>
          ${people(
            { to: 'prep', done: mine, status: mine ? `Pronto · ${picked} cartões · toque para editar` : (picked == null ? 'Toque para preparar' : `Você escolheu ${picked}, mas falta tocar em <b>Pronto</b>`) },
            { done: theirs, status: theirs ? '✓ Já escolheu' : 'Ainda escolhendo…' },
          )}
        </section>
        <p class="hint reveal">💡 O total de cartões é a média dos dois pedidos, arredondada para cima. ${avail} ${plural(avail, 'opção disponível', 'opções disponíveis')}${s.round > 1 ? ' nesta rodada' : ''}.</p>`;
    }

    if (stage === 'swipe') {
      const total = s.deck.length;
      const a = s.prep.p1.count, b = s.prep.p2.count;
      const extras = s.extra.p1.length + s.extra.p2.length;
      const customs = new Set([...s.prep.p1.added, ...s.prep.p2.added]).size;
      const extraCards = total - (s.baseSize || total) - extras;
      let calc = '';
      if (a != null && b != null) {
        const avg = (a + b) / 2;
        calc = `(${a} + ${b}) ÷ 2 = ${fmt(avg)}${avg % 1 ? ` → <b>${s.requested}</b>` : ''}`;
        if (s.baseSize > s.requested) calc += ' · ampliado para caber as opções de vocês';
        if (s.baseSize < s.requested) calc += ` · limitado às ${s.baseSize} opções disponíveis`;
      }
      const notes = {
        nomatch: (n) => `😅 Nenhum match nesse lote. Liberamos <b>mais ${n} cartões</b> — bora de novo!`,
        more: (n) => `➕ <b>${n} cartões novos</b> no jogo. Cada um faz swipe neles.`,
      };
      const lb = s.lastBatch;
      const nMine = logic.swipedCount(s, me), nTheirs = logic.swipedCount(s, q);
      const doneMine = logic.isDone(s, me), doneTheirs = logic.isDone(s, q);
      body = `
        ${roundChip}
        ${lb && notes[lb.reason] ? `<div class="notice reveal" role="status">${notes[lb.reason](lb.n)}</div>` : ''}
        <section class="panel deck-info reveal">
          <span class="deck-num">${total}</span>
          <div>
            <b>cartões nesta sessão</b>
            ${calc ? `<p class="muted small formula">${calc}</p>` : ''}
            <div class="mini-chips">
              ${customs ? `<span>✨ ${customs} ${plural(customs, 'sugestão', 'sugestões')} de vocês</span>` : ''}
              ${extraCards > 0 ? `<span>➕ ${extraCards} de ${plural(s.batches, 'lote extra', 'lotes extras')}</span>` : ''}
              ${extras ? `<span>✨ ${extras} ${plural(extras, 'opção extra', 'opções extras')}</span>` : ''}
            </div>
          </div>
        </section>
        <section class="panel reveal">
          <h2 class="panel-title"><span class="step-n">2</span>Hora do swipe</h2>
          <p class="muted">Os dois respondem os mesmos cartões. Ninguém vê as respostas do outro.</p>
          ${people(
            { to: 'swipe', done: doneMine, disabled: doneMine, status: doneMine ? 'Concluído ✓' : (nMine ? `Continuar · ${nMine}/${total}` : `Começar · ${total} cartões`), progress: Math.round((nMine / total) * 100) },
            { done: doneTheirs, status: doneTheirs ? '✓ Terminou' : (nTheirs ? `Fazendo swipe · ${nTheirs}/${total}` : 'Ainda não começou'), progress: Math.round((nTheirs / total) * 100) },
          )}
        </section>
        ${doneMine && !doneTheirs ? `<p class="hint reveal">⏳ Assim que ${esc(name(q))} terminar, os matches aparecem aqui sozinhos.</p>` : ''}`;
    }

    if (stage === 'matches') {
      const m = logic.matches(s);
      body = `
        <section class="match-hero">
          <div class="match-burst reveal" aria-hidden="true">${C.adult ? '🖤' : '💘'}</div>
          <h2 class="display reveal">Deu match!</h2>
          <p class="reveal">Vocês dois curtiram <b>${m.length} ${plural(m.length, 'opção', 'opções')}</b>.</p>
        </section>
        <ul class="match-list">${m.map((id) => matchItem(map.get(id), C)).join('')}</ul>
        ${C.adult ? '<p class="hint reveal">🖤 Lembrem: match é um convite para conversar, não uma obrigação.</p>' : ''}
        <div class="stack-actions reveal">
          <button class="btn btn-primary btn-block" data-act="startRank">${m.length > 1 ? 'Ordenar por preferência →' : 'Ver resultado →'}</button>
          <button class="btn btn-ghost btn-block" data-act="more">➕ Quero mais opções</button>
        </div>`;
      after = (root) => {
        const key = `${s.sid}:${m.join(',')}`;
        if (!state.celebrated.has(key)) {
          state.celebrated.add(key);
          fx.pop(root.querySelector('.match-burst'));
          setTimeout(() => fx.confetti(cat), 250);
        }
      };
    }

    if (stage === 'rank') {
      const m = logic.matches(s);
      const okMine = logic.validRanking(s.rankings[me], m), okTheirs = logic.validRanking(s.rankings[q], m);
      body = `
        <section class="panel reveal">
          <h2 class="panel-title"><span class="step-n">4</span>Ordenem os matches</h2>
          <p class="muted">Cada um coloca os ${m.length} matches em ordem — <b>1 = o que mais quer</b>.</p>
          ${people(
            { to: 'rank', done: okMine, status: okMine ? 'Ordem salva · toque para editar' : 'Toque para ordenar' },
            { done: okTheirs, status: okTheirs ? '✓ Já ordenou' : 'Ainda ordenando…' },
          )}
        </section>
        <h3 class="section-title reveal">Os matches de vocês</h3>
        <ul class="match-list compact">${m.map((id) => matchItem(map.get(id), C)).join('')}</ul>
        <button class="btn btn-ghost btn-block reveal" data-act="more">➕ Quero mais opções</button>`;
    }

    let finalRes = null;
    if (stage === 'final') {
      const m = logic.matches(s);
      const r1 = m.length === 1 ? m : s.rankings.p1;
      const r2 = m.length === 1 ? m : s.rankings.p2;
      const res = logic.score(m, r1, r2, s.tieBreak);
      finalRes = res;
      const top = res.rows[0];
      const fav = map.get(top.id);
      body = `
        ${roundChip}
        <section class="result-hero">
          <p class="eyebrow reveal">${res.isTie ? 'Empate no topo!' : 'A favorita dos dois'}</p>
          <div class="fav-card reveal">
            <span class="fav-crown" aria-hidden="true">${C.adult ? '✦' : '👑'}</span>
            <div class="fav-art"><span>${esc(fav.emoji)}</span></div>
            <h2 class="display">${esc(fav.text)}</h2>
            ${fav.desc ? `<p class="muted">${esc(fav.desc)}</p>` : ''}
            <div class="fav-meta"><span>${top.compat}% compatível</span><span>${esc(name('p1'))} #${top.r1}</span><span>${esc(name('p2'))} #${top.r2}</span></div>
          </div>
          ${res.isTie ? '<button class="btn btn-ghost btn-block reveal" data-act="coin">🪙 Desempatar no cara ou coroa</button>' : ''}
        </section>
        <section class="panel ring-panel reveal">
          <div class="ring-wrap">
            <svg class="ring" viewBox="0 0 120 120" aria-hidden="true">
              <defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="stop-1"/><stop offset="1" class="stop-2"/></linearGradient></defs>
              <circle class="ring-bg" cx="60" cy="60" r="52"/>
              <circle class="ring-fg" cx="60" cy="60" r="52" stroke="url(#ringGrad)"/>
            </svg>
            <div class="ring-label"><b><span id="ring-n">${res.overall}</span>%</b><span class="ring-cap">sintonia</span></div>
          </div>
          <div>
            <b>Compatibilidade geral</b>
            <p class="muted small">${m.length} ${plural(m.length, 'match', 'matches')} em ${s.deck.length} cartões. Quanto mais perto vocês ordenaram cada match, maior a sintonia.</p>
          </div>
        </section>
        ${m.length > 1 ? `
        <h3 class="section-title reveal">Ranking final</h3>
        <ol class="result-list">
          ${res.rows.map((r, i) => {
            const o = map.get(r.id);
            return `<li class="result-row reveal">
              <span class="pos">${i + 1}</span>
              <span class="r-emoji" aria-hidden="true">${esc(o.emoji)}</span>
              <div class="r-main">
                <b>${esc(o.text)}</b>
                <small>${esc(name('p1'))} #${r.r1} · ${esc(name('p2'))} #${r.r2}</small>
                <span class="bar"><i style="--w:${r.compat}%"></i></span>
              </div>
              <span class="r-pct">${r.compat}%</span>
            </li>`;
          }).join('')}
        </ol>
        <details class="explain reveal">
          <summary>Como calculamos?</summary>
          <p><b>Ordem final:</b> cada um dá ${m.length} pontos para a sua 1ª opção, ${m.length - 1} para a 2ª e assim por diante. Ganha quem somar mais.</p>
          <p><b>Compatibilidade de cada opção:</b> todo match já começa com 50% (os dois curtiram). Os outros 50% dependem da distância entre as posições: mesma posição = 100%, posições opostas = 50%.</p>
        </details>` : ''}
        <div class="stack-actions reveal">
          <button class="btn btn-primary btn-block" data-act="again">🔁 Jogar de novo</button>
          <button class="btn btn-ghost btn-block" data-act="more">➕ Quero mais opções (nesta rodada)</button>
          <button class="btn btn-ghost btn-block" data-act="home">Voltar ao início</button>
        </div>`;
      after = (root) => {
        fx.ring(root.querySelector('.ring-fg'), res.overall);
        fx.countUp(root.querySelector('#ring-n'), res.overall);
        const key = `${s.sid}:final:${res.rows.map((r) => r.id).join(',')}`;
        if (!state.celebrated.has(key)) {
          state.celebrated.add(key);
          fx.pop(root.querySelector('.fav-art'));
          setTimeout(() => fx.confetti(cat, true), 300);
        }
      };
    }

    if (stage === 'exhausted') {
      body = `
        <section class="panel empty reveal">
          <div class="big-emoji" aria-hidden="true">🫠</div>
          <h2>Ainda sem match…</h2>
          <p>Vocês já viram ${s.deck.length ? `todos os ${s.deck.length} cartões disponíveis` : 'todas as opções'} ${s.round > 1 ? 'desta rodada' : 'desta categoria'} e nenhum foi curtido pelos dois.</p>
          <p class="muted">Que tal adicionar opções suas? Elas entram direto no jogo.</p>
          ${people(
            { to: 'prep', mode: 'extra', status: 'Adicionar opções' },
            { status: 'Pode adicionar no celular dele(a) também' },
          )}
          ${s.round > 1 || s.seen.length ? '<button class="btn btn-ghost btn-block" data-act="reset">↺ Refazer do zero (libera todas as opções)</button>' : ''}
        </section>`;
    }

    return {
      html: `
        ${topbar({
          left: '<button class="icon-btn" data-act="home" aria-label="Voltar ao início">‹</button>',
          title: `<span aria-hidden="true">${C.emoji}</span> ${C.name}`,
          right: meButton(),
        })}
        <section class="lobby-hero reveal">
          <div class="lobby-emoji" aria-hidden="true">${C.emoji}</div>
          <div>
            <p class="eyebrow">${C.subtitle ? esc(C.subtitle) : 'Sessão de ' + esc(C.name)} ${syncPill()}</p>
            <h1 class="lobby-title">${esc(C.tagline)}</h1>
          </div>
        </section>
        ${stepper(stage)}
        ${body}
        ${historyPanel(hist)}
        ${stage !== 'final' ? '<button class="link-btn reveal" data-act="reset">Refazer do zero</button>' : ''}`,
      actions: {
        home: () => go('home'),
        me: () => meMenu(),
        share: () => shareLink(false),
        go: (el) => go(el.dataset.to, { cat, p: me, mode: el.dataset.mode || '' }),
        switch: async () => {
          if (await askPin(q)) { setMe(q); ui.toast(`Agora é ${name(q)}`, { icon: '🔁' }); render({ quiet: true }); }
        },
        reset: async () => {
          const ok = await ui.confirm('Refazer do zero?', `Isso limpa as escolhas de ${esc(name('p1'))} e ${esc(name('p2'))} em ${esc(C.name)} e libera todas as opções de novo. As opções e o histórico continuam salvos.`, { ok: 'Refazer', danger: true });
          if (!ok) return;
          await db.resetSession(cat);
          ui.toast('Sessão reiniciada', { icon: '↺' });
          render();
        },
        startRank: async () => {
          const fresh = await loadSession(cat);   // evita sobrescrever algo feito no outro celular
          fresh.rankFor = logic.matches(fresh).join(',');
          await db.saveMeta(cat, fresh);
          render();
        },
        more: () => moreOptions(cat),
        again: () => playAgain(cat, s, finalRes, map),
        coin: async () => {
          const fresh = await loadSession(cat);
          const m = logic.matches(fresh);
          const res = logic.score(m, fresh.rankings.p1, fresh.rankings.p2, null);
          const pick = res.tied[logic.rand(res.tied.length)];
          fresh.tieBreak = pick;
          await db.saveMeta(cat, fresh);
          ui.toast(`Deu ${map.get(pick).text}!`, { icon: '🪙' });
          render();
        },
      },
      mount(root) {
        if (after) after(root);
        liveRefresh([`session:${cat}`, `history:${cat}`, 'settings', 'presence']);
      },
    };
  };

  /* ------------------------ Preparar (área pessoal) ------------------------ */
  VIEWS.prep = async ({ cat, p, mode }) => {
    if (!p || p !== state.me) { go('lobby', { cat }); return null; }
    const C = catById(cat);
    const s = await loadSession(cat);
    const extra = mode === 'extra';
    if ((extra && !s.baseDeck) || (!extra && s.baseDeck)) { go('lobby', { cat }); return null; }
    const { list, map } = await optionsOf(cat);
    // Quem já tocou em "Pronto" continua pronto enquanto edita: antes, reabrir esta tela
    // e sair pelo "voltar" do celular desmarcava a pessoa e a partida nunca começava.
    const wasReady = !extra && s.prep[p].ready;
    /** A sessão já andou (sorteio feito, reset ou nova rodada)? Então não grava por cima. */
    const movedOn = async () => {
      const f = await db.getSession(cat);
      return !f || f.sid !== s.sid || (!extra && !!f.baseDeck);
    };
    const added = () => (extra ? s.extra[p] : s.prep[p].added);
    const createdNow = new Set();
    let avail = availableIds(list, s).length;
    const visible = list.filter((o) => !o.hidden).length;
    const lim = () => ({ min: avail ? Math.min(3, avail) : 0, max: avail });
    let count = Math.max(lim().min, Math.min(lim().max, s.prep[p].count == null ? Math.min(15, avail) : s.prep[p].count));
    let setCount = () => {};
    let refreshLimits = () => {};
    let finished = false;

    const chip = (o) => `<li class="added-chip" data-id="${o.id}"><span>${esc(o.emoji)} ${esc(o.text)}</span><button type="button" data-act="remove" data-id="${o.id}" aria-label="Remover ${esc(o.text)}">✕</button></li>`;
    const maxNote = () => `Máximo: <b>${avail}</b>${s.seen.length ? ` (${visible} opções − ${s.seen.length} já vistas)` : ''}. O app usa a média de vocês dois.`;

    return {
      html: `
        ${topbar({
          left: '<button class="icon-btn" data-act="close" aria-label="Fechar">✕</button>',
          title: `<span aria-hidden="true">${C.emoji}</span> ${C.name}`,
          right: avatar(p, 'av-sm'),
        })}
        <section class="private-hero reveal">
          <p class="eyebrow">🔒 Área de ${esc(name(p))}${s.round > 1 ? ` · Rodada ${s.round}` : ''}</p>
          <h1 class="display">${extra ? 'Adicionar ao jogo' : 'Preparar a sessão'}</h1>
        </section>
        <section class="panel reveal">
          <h2 class="panel-title">${extra ? `Quais ${C.addWhat} incluir?` : `Quer adicionar ${C.addWhat}?`}</h2>
          <p class="muted small">${extra ? 'Elas entram direto como cartões novos.' : 'Opcional. O que você adicionar entra com certeza nos cartões desta sessão.'}${C.adult ? ' O outro não fica sabendo quem sugeriu.' : ''}</p>
          <form class="add-form" id="add-form" autocomplete="off">
            <div class="emoji-row" role="radiogroup" aria-label="Ícone da opção">
              ${C.emojis.map((e, i) => `<button type="button" class="emoji-pick ${i === 0 ? 'on' : ''}" data-emoji="${e}" role="radio" aria-checked="${i === 0}">${e}</button>`).join('')}
            </div>
            <div class="add-row">
              <input name="text" maxlength="60" placeholder="${esc(C.addHint)}" aria-label="Nova opção" enterkeyhint="done">
              <button class="btn btn-primary btn-icon" type="submit" aria-label="Adicionar">＋</button>
            </div>
          </form>
          <ul class="added-list" id="added-list">${added().map((id) => map.get(id)).filter(Boolean).map(chip).join('')}</ul>
        </section>
        ${extra ? '' : `
        <section class="panel reveal" id="count-panel">
          <h2 class="panel-title">Quantos cartões você quer ver?</h2>
          <div id="count-ui" ${avail ? '' : 'hidden'}>
            <div class="counter">
              <button type="button" class="icon-btn big" data-act="dec" aria-label="Menos">−</button>
              <output class="count-out" id="count-out" aria-live="polite">${count}</output>
              <button type="button" class="icon-btn big" data-act="inc" aria-label="Mais">＋</button>
            </div>
            <input type="range" id="count-range" min="${lim().min}" max="${lim().max}" value="${count}" aria-label="Quantidade de cartões">
          </div>
          <p class="muted small center" id="count-none" ${avail ? 'hidden' : ''}>Vocês já viram todas as opções desta categoria nesta sequência. Adicione opções novas acima — ou use “Refazer do zero” para liberar tudo.</p>
          <p class="muted small center" id="count-note">${maxNote()}</p>
        </section>`}
        <div class="sticky-cta"><button class="btn btn-primary btn-block" data-act="done">${extra ? 'Voltar para o jogo' : 'Pronto ✓'}</button></div>`,
      actions: {
        close: async () => {
          finished = true;
          if (!extra && !(await movedOn())) { s.prep[p].count = count; s.prep[p].ready = wasReady; await db.savePerson(cat, s, p); }
          go('lobby', { cat });
        },
        inc: () => setCount(count + 1),
        dec: () => setCount(count - 1),
        remove: async (el) => {
          const id = el.dataset.id;
          const arr = added();
          const i = arr.indexOf(id);
          if (i >= 0) arr.splice(i, 1);
          await db.savePerson(cat, s, p);
          const swipedByAnyone = PEOPLE.some((x) => id in s.swipes[x]);
          if (createdNow.has(id) && !swipedByAnyone) {
            await db.removeOption(cat, id);
            createdNow.delete(id);
            avail = Math.max(0, avail - 1);
            refreshLimits();
          }
          const li = el.closest('li');
          if (window.gsap) gsap.to(li, { scale: 0.6, opacity: 0, duration: 0.2, onComplete: () => li.remove() }); else li.remove();
        },
        done: async () => {
          if (extra) {
            finished = true;
            ui.toast(added().length ? 'Opções novas no jogo!' : 'Nada novo adicionado', { icon: '✨' });
            return go('lobby', { cat });
          }
          if (!avail && !added().length) { ui.toast('Adicione pelo menos uma opção para jogar', { icon: '✍️' }); return; }
          finished = true;
          if (await movedOn()) return go('lobby', { cat });
          s.prep[p].count = Math.max(lim().min, Math.min(lim().max, count));
          s.prep[p].ready = true;
          await db.savePerson(cat, s, p);
          const fresh = await db.getSession(cat);
          const q = other(p);
          if (fresh && fresh.prep[q].ready) ui.toast('Tudo pronto! Hora do swipe 🎉', { icon: '🃏' });
          else ui.toast(`Pronto! Agora falta ${name(q)}`, { icon: '⏳' });
          go('lobby', { cat });
        },
      },
      mount(root) {
        const form = root.querySelector('#add-form');
        const input = form.querySelector('input');
        const listEl = root.querySelector('#added-list');
        const range = root.querySelector('#count-range');
        const out = root.querySelector('#count-out');
        let emoji = C.emojis[0];

        setCount = (v) => {
          const { min, max } = lim();
          count = Math.max(min, Math.min(max, v));
          if (out) out.textContent = count;
          if (range) range.value = count;
          if (out && window.gsap && !fx.reduceMotion()) gsap.fromTo(out, { scale: 1.15 }, { scale: 1, duration: 0.3, ease: 'back.out(2)' });
        };
        // atualiza o máximo quando entram opções novas
        refreshLimits = () => {
          if (!range) return;
          const { min, max } = lim();
          range.min = min; range.max = max;
          root.querySelector('#count-ui').hidden = !avail;
          root.querySelector('#count-none').hidden = !!avail;
          root.querySelector('#count-note').innerHTML = maxNote();
          setCount(count || Math.min(15, avail));
        };
        if (range) range.addEventListener('input', () => setCount(Number(range.value)));

        form.querySelector('.emoji-row').addEventListener('click', (e) => {
          const b = e.target.closest('.emoji-pick');
          if (!b) return;
          emoji = b.dataset.emoji;
          form.querySelectorAll('.emoji-pick').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
        });

        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const text = input.value.trim().replace(/\s+/g, ' ');
          if (!text) {
            if (window.gsap) gsap.fromTo(input, { x: -8 }, { x: 0, duration: 0.4, ease: 'elastic.out(1.2,0.3)' });
            return;
          }
          const fresh = await db.getOptions(cat);
          let opt = fresh.find((o) => norm(o.text) === norm(text));
          if (opt) {
            if (opt.hidden) opt = await db.updateOption(cat, opt.id, { hidden: false });
            if (added().includes(opt.id)) { ui.toast('Essa já está na sua lista', { icon: '👍' }); input.value = ''; return; }
            ui.toast('Essa opção já existia — garantida na sessão', { icon: '✅' });
          } else {
            opt = await db.addOption(cat, { emoji, text, addedBy: p });
            createdNow.add(opt.id);
            avail += 1;
            refreshLimits();
          }
          map.set(opt.id, opt);
          added().push(opt.id);
          await db.savePerson(cat, s, p);
          listEl.insertAdjacentHTML('beforeend', chip(opt));
          fx.pop(listEl.lastElementChild);
          input.value = '';
          input.focus();
        });

        // o outro ficou pronto (sorteio feito), resetou ou abriu nova rodada enquanto você prepara
        const off = db.watch(`session:${cat}:meta`, async () => {
          if (finished || !(await movedOn()) || finished) return;
          finished = true;
          const fresh = await db.getSession(cat);
          if (fresh && fresh.sid === s.sid) ui.toast('Os dois estão prontos! Hora do swipe', { icon: '🃏' });
          else ui.toast('A sessão foi reiniciada no outro celular', { icon: '🔁' });
          go('lobby', { cat });
        });
        onCleanup(off);
      },
    };
  };

  /* ------------------------- Swipe (área pessoal) ------------------------- */
  VIEWS.swipe = async ({ cat, p }) => {
    if (!p || p !== state.me) { go('lobby', { cat }); return null; }
    const C = catById(cat);
    const s = await loadSession(cat);
    if (!s.deck || !s.deck.length) { go('lobby', { cat }); return null; }
    const { map } = await optionsOf(cat);
    const all = s.deck.map((id) => map.get(id)).filter(Boolean);
    const total = all.length;
    const before = all.filter((o) => o.id in s.swipes[p]).length;
    const items = all.filter((o) => !(o.id in s.swipes[p]));   // só o que falta responder
    const stack = [];   // para desfazer nesta vez
    let deck = null;
    let undo = () => {};
    let left = false;

    return {
      html: `
        ${topbar({
          left: '<button class="icon-btn" data-act="close" aria-label="Sair">✕</button>',
          title: `<span aria-hidden="true">${C.emoji}</span> ${C.name}`,
          right: `<span class="counter-pill" aria-live="polite"><b id="sw-count">${Math.min(before + 1, total)}</b>/${total}</span>`,
        })}
        <div class="progress" aria-hidden="true"><i id="sw-bar" style="width:${(before / total) * 100}%"></i></div>
        <p class="swipe-who">🔒 Vez de <b>${esc(name(p))}</b></p>
        <div class="deck" id="deck"></div>
        <div class="swipe-actions" id="swipe-actions">
          <button class="act act-nope" data-act="nope" aria-label="Passo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
          <button class="act act-undo" data-act="undo" aria-label="Desfazer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/></svg></button>
          <button class="act act-like" data-act="like" aria-label="Gostei"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.6 0 5.6 3.5 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg></button>
        </div>
        <p class="swipe-hint">Arraste ➜ para <b>gostei</b> · ⬅ para <b>passo</b></p>`,
      actions: {
        close: () => { left = true; go('lobby', { cat }); },
        like: () => deck && deck.swipe(true),
        nope: () => deck && deck.swipe(false),
        undo: () => undo(),
        finish: () => { left = true; go('lobby', { cat }); },
      },
      mount(root) {
        const deckEl = root.querySelector('#deck');
        const countEl = root.querySelector('#sw-count');
        const barEl = root.querySelector('#sw-bar');
        const actionsEl = root.querySelector('#swipe-actions');
        const likeBtn = actionsEl.querySelector('.act-like');
        const nopeBtn = actionsEl.querySelector('.act-nope');

        const upd = () => {
          const n = before + deck.index;
          countEl.textContent = Math.min(n + 1, total);
          barEl.style.width = `${(n / total) * 100}%`;
        };
        const hideDone = () => {
          const d = deckEl.querySelector('.done-panel');
          if (d) d.remove();
          root.classList.remove('is-finished');
        };
        const showDone = async () => {
          if (deckEl.querySelector('.done-panel')) return;
          const q = other(p);
          const fresh = await db.getSession(cat);
          const otherDone = fresh && fresh.sid === s.sid && logic.isDone(fresh, q);
          deckEl.insertAdjacentHTML('beforeend', `
            <div class="done-panel">
              <div class="done-emoji" aria-hidden="true">${C.adult ? '🖤' : '🎉'}</div>
              <h2 class="display">Prontinho, ${esc(name(p))}!</h2>
              <p>${otherDone ? 'Os dois terminaram! Vamos ver se deu match.' : `Assim que <b>${esc(name(q))}</b> terminar, os matches aparecem para vocês dois.`}</p>
              ${otherDone ? '' : `<p class="muted small">Num celular só? Passe para ${esc(name(q))}.</p>`}
              <button class="btn btn-primary btn-block" data-act="finish">${otherDone ? 'Ver se deu match 💘' : 'Concluir'}</button>
              <button class="btn btn-ghost btn-block" data-act="undo">↺ Desfazer o último</button>
            </div>`);
          root.classList.add('is-finished');
          const panel = deckEl.querySelector('.done-panel');
          if (window.gsap && !fx.reduceMotion()) gsap.fromTo(panel, { y: 30, opacity: 0, scale: 0.96 }, { y: 0, opacity: 1, scale: 1, duration: 0.5, ease: 'power3.out' });
          barEl.style.width = '100%';
        };

        deck = new CB.SwipeDeck(deckEl, {
          items,
          index: 0,
          render: (o) => cardHTML(o, C),
          onSwipe: (o, liked) => {
            s.swipes[p][o.id] = liked;
            stack.push(o.id);
            upd();
            db.savePerson(cat, s, p);
          },
          onEmpty: showDone,
          onDrag: (v) => {
            if (!window.gsap) return;
            gsap.set(likeBtn, { scale: 1 + 0.18 * Math.max(0, v) });
            gsap.set(nopeBtn, { scale: 1 + 0.18 * Math.max(0, -v) });
          },
        });

        undo = () => {
          if (!stack.length) { ui.toast(before ? 'Só dá para desfazer os cartões desta vez' : 'Nada para desfazer', { icon: '🤷' }); return; }
          const id = stack[stack.length - 1];
          const liked = s.swipes[p][id] === true;
          hideDone();
          if (deck.undo(liked)) {
            stack.pop();
            delete s.swipes[p][id];
            db.savePerson(cat, s, p);
            upd();
          }
        };

        const onKey = (e) => {
          if (document.querySelector('.overlay')) return;
          if (e.key === 'ArrowRight') deck.swipe(true);
          else if (e.key === 'ArrowLeft') deck.swipe(false);
          else if (e.key === 'Backspace' || (e.key === 'z' && (e.metaKey || e.ctrlKey))) undo();
        };
        document.addEventListener('keydown', onKey);
        onCleanup(() => document.removeEventListener('keydown', onKey));

        // reset ou nova rodada no outro celular: sai do swipe
        const off = db.watch(`session:${cat}:meta`, async () => {
          if (left) return;
          const fresh = await db.getSession(cat);
          if (!fresh || fresh.sid !== s.sid) {
            left = true;
            ui.toast('A sessão foi reiniciada no outro celular', { icon: '🔁' });
            go('lobby', { cat });
          }
        });
        onCleanup(off);
      },
    };
  };

  /* ------------------------ Ordenar (área pessoal) ------------------------ */
  VIEWS.rank = async ({ cat, p }) => {
    if (!p || p !== state.me) { go('lobby', { cat }); return null; }
    const C = catById(cat);
    const s = await loadSession(cat);
    const m = logic.matches(s);
    if (m.length < 2 || s.rankFor !== m.join(',')) { go('lobby', { cat }); return null; }
    const { map } = await optionsOf(cat);
    const order = logic.validRanking(s.rankings[p], m) ? s.rankings[p].slice() : logic.shuffle(m);

    const item = (o, i) => `
      <li class="rank-item" data-id="${o.id}">
        <span class="rank-n">${i + 1}</span>
        <span class="rank-emoji" aria-hidden="true">${esc(o.emoji)}</span>
        <span class="rank-text">${esc(o.text)}</span>
        <span class="rank-btns">
          <button type="button" class="mini" data-act="up" aria-label="Subir ${esc(o.text)}">▲</button>
          <button type="button" class="mini" data-act="down" aria-label="Descer ${esc(o.text)}">▼</button>
        </span>
        <span class="handle" aria-hidden="true">⠿</span>
      </li>`;

    let listEl = null;
    const renumber = () => listEl.querySelectorAll('.rank-n').forEach((n, i) => { n.textContent = i + 1; });
    const move = (li, dir) => {
      const sib = dir < 0 ? li.previousElementSibling : li.nextElementSibling;
      if (!sib) return;
      const h = li.getBoundingClientRect().height + 8;
      if (dir < 0) listEl.insertBefore(li, sib); else listEl.insertBefore(sib, li);
      renumber();
      if (window.gsap && !fx.reduceMotion()) {
        gsap.fromTo(li, { y: dir < 0 ? h : -h }, { y: 0, duration: 0.28, ease: 'power2.out' });
        gsap.fromTo(sib, { y: dir < 0 ? -h : h }, { y: 0, duration: 0.28, ease: 'power2.out' });
      }
    };

    return {
      html: `
        ${topbar({
          left: '<button class="icon-btn" data-act="close" aria-label="Fechar">✕</button>',
          title: `<span aria-hidden="true">${C.emoji}</span> ${C.name}`,
          right: avatar(p, 'av-sm'),
        })}
        <section class="private-hero reveal">
          <p class="eyebrow">🔒 Área de ${esc(name(p))}</p>
          <h1 class="display">Sua ordem</h1>
          <p class="muted">Arraste pelo <b>⠿</b> ou use as setas. <b>1 = o que você mais quer.</b></p>
        </section>
        <ol class="rank-list reveal" id="rank-list">${order.map((id, i) => item(map.get(id), i)).join('')}</ol>
        <div class="sticky-cta"><button class="btn btn-primary btn-block" data-act="save">Salvar minha ordem</button></div>`,
      actions: {
        close: () => go('lobby', { cat }),
        up: (el) => move(el.closest('li'), -1),
        down: (el) => move(el.closest('li'), 1),
        save: async () => {
          s.rankings[p] = [...listEl.children].map((li) => li.dataset.id);
          await db.savePerson(cat, s, p);
          const q = other(p);
          const fresh = await db.getSession(cat);
          if (fresh && logic.validRanking(fresh.rankings[q], m)) ui.toast('Os dois ordenaram! Vejam o resultado 🏆', { icon: '✨' });
          else ui.toast(`Salvo! Agora falta ${name(q)}`, { icon: '⏳' });
          go('lobby', { cat });
        },
      },
      mount(root) {
        listEl = root.querySelector('#rank-list');
        if (window.Sortable) {
          window.Sortable.create(listEl, {
            handle: '.handle', animation: 180, ghostClass: 'rank-ghost', chosenClass: 'rank-chosen',
            forceFallback: true, fallbackTolerance: 3, onEnd: renumber,
          });
        }
      },
    };
  };

  /* ----------------------------- Admin ----------------------------- */
  VIEWS.admin = async ({ tab: tabName = 'options', cat = 'comida' }) => {
    if (!state.adminOk) { go('home'); return null; }
    const C = catById(cat) || CATS[0];
    let panel = '';
    const tabs = [['options', 'Opções'], ['people', 'Pessoas e PINs'], ['data', 'Dados']];
    const A = db.adapter;

    if (tabName === 'options') {
      const list = await db.getOptions(C.id);
      const visible = list.filter((o) => !o.hidden).length;
      const lockAdult = C.adult && !state.adminShowAdult;
      panel = `
        <div class="cat-chips reveal" role="tablist" aria-label="Categoria">
          ${CATS.map((c) => `<button type="button" class="cat-chip cat-${c.id} ${c.id === C.id ? 'on' : ''}" data-act="cat" data-cat="${c.id}" role="tab" aria-selected="${c.id === C.id}">${c.emoji} ${c.name}</button>`).join('')}
        </div>
        <div class="admin-toolbar reveal">
          <input type="search" id="opt-search" placeholder="Buscar em ${esc(C.name)}…" aria-label="Buscar opção" ${lockAdult ? 'disabled' : ''}>
          <button class="btn btn-primary" data-act="add">＋ Nova</button>
        </div>
        <p class="muted small reveal">${list.length} opções · ${visible} visíveis · ${list.length - visible} ocultas</p>
        ${lockAdult ? `
          <div class="panel adult-lock reveal">
            <p>🔒 As opções +18 ficam ocultas por discrição.</p>
            <button class="btn btn-ghost" data-act="showAdult">Mostrar opções</button>
          </div>` : `
          <ul class="opt-list" id="opt-list">
            ${list.map((o) => `
              <li class="opt-row ${o.hidden ? 'is-hidden' : ''}" data-id="${o.id}" data-q="${esc(norm(`${o.text} ${o.desc} ${o.tag}`))}">
                <span class="opt-emoji" aria-hidden="true">${esc(o.emoji)}</span>
                <div class="opt-main">
                  <b>${esc(o.text)}</b>
                  ${o.desc ? `<small>${esc(o.desc)}</small>` : ''}
                  <span class="opt-badges">${o.tag ? `<i>${esc(o.tag)}</i>` : ''}${C.adult && o.heat ? `<i>Intensidade ${o.heat}</i>` : ''}${o.custom ? '<i class="b-custom">de vocês</i>' : ''}${o.hidden ? '<i class="b-hidden">oculta</i>' : ''}</span>
                </div>
                <div class="opt-actions">
                  <button type="button" class="mini" data-act="edit" data-id="${o.id}" aria-label="Editar ${esc(o.text)}">✎</button>
                  <button type="button" class="mini" data-act="toggle" data-id="${o.id}" aria-label="${o.hidden ? 'Mostrar' : 'Esconder'} ${esc(o.text)}">${o.hidden ? '👁' : '🙈'}</button>
                  <button type="button" class="mini mini-danger" data-act="del" data-id="${o.id}" aria-label="Remover ${esc(o.text)}">🗑</button>
                </div>
              </li>`).join('')}
          </ul>
          <p class="muted small center" id="no-results" hidden>Nada encontrado.</p>`}
        <button class="btn btn-ghost btn-block reveal" data-act="restore">↺ Restaurar a lista padrão de ${esc(C.name)}</button>`;
    }

    if (tabName === 'people') {
      const s = state.settings;
      panel = `
        <form class="panel reveal" id="names-form" autocomplete="off">
          <h2 class="panel-title">Nomes</h2>
          <label class="field"><span>Pessoa 1</span><input name="n1" maxlength="20" value="${esc(s.names.p1)}" required></label>
          <label class="field"><span>Pessoa 2</span><input name="n2" maxlength="20" value="${esc(s.names.p2)}" required></label>
          <button class="btn btn-primary btn-block" type="submit">Salvar nomes</button>
        </form>
        <section class="panel reveal">
          <h2 class="panel-title">PINs</h2>
          <p class="muted small">Por privacidade, os PINs atuais não aparecem. Toque para criar um novo.</p>
          <div class="row-list">
            <button type="button" class="row-btn" data-act="pin" data-who="p1">${avatar('p1')}<span>Trocar PIN de <b>${esc(name('p1'))}</b></span><i aria-hidden="true">→</i></button>
            <button type="button" class="row-btn" data-act="pin" data-who="p2">${avatar('p2')}<span>Trocar PIN de <b>${esc(name('p2'))}</b></span><i aria-hidden="true">→</i></button>
            <button type="button" class="row-btn" data-act="pin" data-who="admin"><span class="av av-admin">⚙️</span><span>Trocar PIN do <b>admin</b> (Outros)</span><i aria-hidden="true">→</i></button>
          </div>
        </section>
        <section class="panel reveal">
          <h2 class="panel-title">Preferências</h2>
          <label class="field"><span>Cartões liberados por lote extra</span><input type="number" id="batch" min="3" max="30" inputmode="numeric" value="${s.batchSize}"></label>
          <label class="switch-row"><span>Tema escuro neste aparelho</span><input type="checkbox" id="theme-dark" ${theme() !== 'light' ? 'checked' : ''}></label>
        </section>`;
    }

    if (tabName === 'data') {
      const sessions = await Promise.all(CATS.map((c) => db.getSession(c.id)));
      const hists = await Promise.all(CATS.map((c) => db.getHistory(c.id)));
      const totalHist = hists.reduce((a, h) => a + h.length, 0);
      panel = `
        <section class="panel reveal">
          <h2 class="panel-title">Sincronização</h2>
          ${A.kind === 'firebase' ? `
            <p class="small">Status: ${syncPill()}</p>
            <p class="muted small">Os dois celulares usam o mesmo <b>código do casal</b>. Para conectar outro celular, mande o link — ele só precisa abrir uma vez.</p>
            <div class="two-btns">
              <button class="btn btn-primary" data-act="share">📤 Enviar link</button>
              <button class="btn btn-ghost" data-act="showCode">Ver código</button>
            </div>
            <button class="link-btn" data-act="disconnect">Desconectar este aparelho</button>` : `
            <p class="muted small">Modo local: os dados ficam só neste navegador. Para cada um usar o próprio celular, ligue a sincronização com o Firebase (grátis, uns 5 minutos — veja o README).</p>`}
        </section>
        <section class="panel reveal">
          <h2 class="panel-title">Sessões</h2>
          <div class="row-list">
            ${CATS.map((c, i) => `
              <div class="row-item cat-${c.id}">
                <span class="row-emoji" aria-hidden="true">${c.emoji}</span>
                <span class="row-main"><b>${c.name}</b><small>${esc(statusLabel(sessions[i]) || 'Sem sessão')}${hists[i].length ? ` · ${hists[i].length} ${plural(hists[i].length, 'rodada salva', 'rodadas salvas')}` : ''}</small></span>
                <button type="button" class="btn btn-ghost btn-sm" data-act="resetOne" data-cat="${c.id}" ${sessions[i] ? '' : 'disabled'}>Refazer</button>
              </div>`).join('')}
          </div>
          <button class="btn btn-ghost btn-block" data-act="resetAll">↺ Refazer todas as sessões</button>
          <button class="btn btn-ghost btn-block" data-act="clearHist" ${totalHist ? '' : 'disabled'}>🗑 Apagar o histórico de rodadas (${totalHist})</button>
        </section>
        <section class="panel reveal">
          <h2 class="panel-title">Backup das opções</h2>
          <p class="muted small">Exporta as listas e os nomes — sem PINs, sem histórico e sem as escolhas de ninguém.</p>
          <div class="two-btns">
            <button class="btn btn-ghost" data-act="export">⬇ Exportar</button>
            <label class="btn btn-ghost">⬆ Importar<input type="file" accept="application/json,.json" id="import-file" hidden></label>
          </div>
        </section>
        <section class="panel danger-zone reveal">
          <h2 class="panel-title">Zona de perigo</h2>
          <p class="muted small">Apaga opções, sessões, histórico, nomes e PINs${A.kind === 'firebase' ? ' <b>dos dois celulares</b>' : ' deste aparelho'}. As listas e os nomes voltam ao padrão, e cada um cria um PIN novo.</p>
          <button class="btn btn-danger btn-block" data-act="wipe">Apagar tudo e recomeçar</button>
        </section>
        <p class="muted small center">Armazenamento: ${esc(A.name)}</p>`;
    }

    const reload = () => go('admin', { tab: tabName, cat: C.id }, { keepScroll: true });

    async function editOption(o) {
      const isNew = !o;
      o = o || { emoji: C.emojis[0], text: '', desc: '', tag: '', heat: 0 };
      const result = await ui.modal({
        title: isNew ? `Nova opção em ${esc(C.name)}` : 'Editar opção',
        body: `
          <form class="edit-form" autocomplete="off">
            <div class="edit-grid">
              <label class="field"><span>Ícone</span><input name="emoji" maxlength="8" value="${esc(o.emoji)}" class="emoji-input"></label>
              <label class="field"><span>Título</span><input name="text" maxlength="80" value="${esc(o.text)}" required></label>
            </div>
            <label class="field"><span>Descrição (opcional)</span><input name="desc" maxlength="140" value="${esc(o.desc)}"></label>
            <label class="field"><span>Etiqueta (opcional)</span><input name="tag" maxlength="30" value="${esc(o.tag)}" placeholder="Ex.: Delivery, Cultura…"></label>
            ${C.adult ? `<label class="field"><span>Intensidade</span><select name="heat">${[0, 1, 2, 3].map((h) => `<option value="${h}" ${Number(o.heat) === h ? 'selected' : ''}>${['Sem indicação', 'Leve', 'Média', 'Ousada'][h]}</option>`).join('')}</select></label>` : ''}
          </form>`,
        actions: [
          { label: 'Cancelar', value: null, kind: 'ghost' },
          {
            label: 'Salvar', kind: 'primary',
            value: (sheet) => {
              const f = sheet.querySelector('form');
              const text = f.text.value.trim();
              if (!text) { f.text.focus(); return undefined; }
              return { emoji: f.emoji.value.trim() || '✨', text, desc: f.desc.value.trim(), tag: f.tag.value.trim(), heat: f.heat ? Number(f.heat.value) : 0 };
            },
          },
        ],
      });
      if (!result) return;
      if (isNew) await db.addOption(C.id, result);
      else await db.updateOption(C.id, o.id, result);
      ui.toast(isNew ? 'Opção adicionada' : 'Opção salva', { icon: '✅' });
      reload();
    }

    return {
      html: `
        ${topbar({
          left: '<button class="icon-btn" data-act="home" aria-label="Voltar ao início">‹</button>',
          title: '⚙️ Admin',
          right: '<button class="icon-btn" data-act="home" aria-label="Sair do admin">🔒</button>',
        })}
        <nav class="tabs reveal" role="tablist">
          ${tabs.map(([k, l]) => `<button type="button" role="tab" class="tab ${k === tabName ? 'on' : ''}" aria-selected="${k === tabName}" data-act="tab" data-tab="${k}">${l}</button>`).join('')}
        </nav>
        ${panel}`,
      actions: {
        home: () => { state.adminShowAdult = false; go('home'); },
        tab: (el) => go('admin', { tab: el.dataset.tab, cat: C.id }),
        cat: (el) => go('admin', { tab: tabName, cat: el.dataset.cat }, { keepScroll: true }),
        showAdult: () => { state.adminShowAdult = true; reload(); },
        add: () => editOption(null),
        edit: async (el) => {
          const o = (await db.getOptions(C.id)).find((x) => x.id === el.dataset.id);
          if (o) editOption(o);
        },
        toggle: async (el) => {
          const o = (await db.getOptions(C.id)).find((x) => x.id === el.dataset.id);
          if (!o) return;
          await db.updateOption(C.id, o.id, { hidden: !o.hidden });
          ui.toast(o.hidden ? 'Opção visível de novo' : 'Opção escondida dos cartões', { icon: o.hidden ? '👁' : '🙈' });
          reload();
        },
        del: async (el) => {
          const o = (await db.getOptions(C.id)).find((x) => x.id === el.dataset.id);
          if (!o) return;
          const ok = await ui.confirm('Remover opção?', `“${esc(o.text)}” sai da lista de ${esc(C.name)}. Se quiser só tirar dos cartões por um tempo, use esconder.`, { ok: 'Remover', danger: true });
          if (!ok) return;
          await db.removeOption(C.id, o.id);
          ui.toast('Opção removida', { icon: '🗑' });
          reload();
        },
        restore: async () => {
          const ok = await ui.confirm('Restaurar a lista padrão?', `As opções originais de ${esc(C.name)} voltam como eram (edições e remoções são desfeitas). As opções criadas por vocês continuam.`, { ok: 'Restaurar' });
          if (!ok) return;
          await db.restoreDefaults(C.id);
          ui.toast('Lista restaurada', { icon: '↺' });
          reload();
        },
        pin: async (el) => {
          const who = el.dataset.who;
          const label = who === 'admin' ? 'do admin' : `de ${name(who)}`;
          const v = await ui.pin({ mode: 'create', title: `Novo PIN ${label}`, subtitle: 'Quatro números.', avatar: who === 'admin' ? '⚙️' : avatar(who, 'av-lg') });
          if (!v) return;
          const others = ['p1', 'p2', 'admin'].filter((k) => k !== who).map((k) => state.settings.pins[k]);
          if (others.includes(v)) { ui.toast('Esse PIN já é de outra pessoa. Escolha outro.', { icon: '🙃' }); return; }
          state.settings.pins[who] = v;
          await saveSettings();
          ui.toast(`PIN ${label} atualizado`, { icon: '🔑' });
        },
        resetOne: async (el) => {
          const c = catById(el.dataset.cat);
          const ok = await ui.confirm(`Refazer ${c.name}?`, 'As escolhas desta sessão serão apagadas e todas as opções liberadas de novo. O histórico continua.', { ok: 'Refazer', danger: true });
          if (!ok) return;
          await db.resetSession(c.id);
          ui.toast(`Sessão de ${c.name} reiniciada`, { icon: '↺' });
          reload();
        },
        resetAll: async () => {
          const ok = await ui.confirm('Refazer todas as sessões?', 'Todas as escolhas de todas as categorias serão apagadas. Opções, histórico e PINs continuam.', { ok: 'Refazer tudo', danger: true });
          if (!ok) return;
          await db.resetAllSessions();
          ui.toast('Todas as sessões foram reiniciadas', { icon: '↺' });
          reload();
        },
        clearHist: async () => {
          const ok = await ui.confirm('Apagar o histórico?', 'As rodadas salvas de todas as categorias serão apagadas.', { ok: 'Apagar', danger: true });
          if (!ok) return;
          await db.clearAllHistory();
          ui.toast('Histórico apagado', { icon: '🗑' });
          reload();
        },
        share: () => shareLink(false),
        showCode: () => ui.modal({
          title: 'Código do casal',
          body: `<p>Quem tiver este código entra no espaço de vocês. Não publique em lugar nenhum.</p><p class="code-box">${esc(A.code)}</p>`,
          actions: [{ label: 'Fechar', value: true, kind: 'primary' }],
        }),
        disconnect: async () => {
          const ok = await ui.confirm('Desconectar este aparelho?', 'Os dados continuam salvos no espaço do casal. Para voltar, abra o link ou digite o código de novo.', { ok: 'Desconectar', danger: true });
          if (!ok) return;
          device.del(KEY.code);
          setMe(null);
          location.reload();
        },
        export: async () => {
          const data = await db.exportData();
          const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `combinou-opcoes-${new Date().toISOString().slice(0, 10)}.json`;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 2000);
          ui.toast('Backup exportado', { icon: '⬇' });
        },
        wipe: async () => {
          const ok = await ui.confirm('Apagar tudo?', `Opções, sessões, histórico, nomes e PINs${A.kind === 'firebase' ? ' dos dois celulares' : ''} serão apagados. As listas voltam ao padrão e cada um cria um PIN novo. Não dá para desfazer.`, { ok: 'Apagar tudo', danger: true });
          if (!ok) return;
          await db.resetEverything();
          state.settings = await db.getSettings();
          state.celebrated.clear();
          setMe(null);
          ui.toast('Tudo apagado. Vamos recomeçar!', { icon: '🧹' });
          go('home');
        },
      },
      mount(root) {
        const search = root.querySelector('#opt-search');
        if (search) {
          search.addEventListener('input', () => {
            const q = norm(search.value);
            let shown = 0;
            root.querySelectorAll('.opt-row').forEach((li) => {
              const ok = !q || li.dataset.q.includes(q);
              li.hidden = !ok;
              if (ok) shown++;
            });
            const nr = root.querySelector('#no-results');
            if (nr) nr.hidden = shown > 0;
          });
        }
        const names = root.querySelector('#names-form');
        if (names) {
          names.addEventListener('submit', async (e) => {
            e.preventDefault();
            const n1 = names.n1.value.trim(), n2 = names.n2.value.trim();
            if (!n1 || !n2) return;
            state.settings.names = { p1: n1, p2: n2 };
            await saveSettings();
            ui.toast('Nomes salvos', { icon: '✅' });
            reload();
          });
        }
        const batch = root.querySelector('#batch');
        if (batch) {
          batch.addEventListener('change', async () => {
            const v = Math.max(3, Math.min(30, Number(batch.value) || 10));
            batch.value = v;
            state.settings.batchSize = v;
            await saveSettings();
            ui.toast(`Lotes extras com ${v} cartões`, { icon: '✅' });
          });
        }
        const themeBox = root.querySelector('#theme-dark');
        if (themeBox) {
          themeBox.addEventListener('change', () => { device.set(KEY.theme, themeBox.checked ? 'dark' : 'light'); applyTheme(); });
        }
        const file = root.querySelector('#import-file');
        if (file) {
          file.addEventListener('change', async () => {
            const f = file.files && file.files[0];
            if (!f) return;
            try {
              await db.importData(JSON.parse(await f.text()));
              state.settings = await db.getSettings();
              ui.toast('Backup importado', { icon: '⬆' });
              reload();
            } catch (err) {
              ui.toast('Não consegui ler esse arquivo', { icon: '⚠️' });
            }
          });
        }
      },
    };
  };

  /* =======================================================================
     Conexão e início do app
     ======================================================================= */
  function randomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    const a = new Uint32Array(26);
    window.crypto.getRandomValues(a);
    return Array.from(a, (n) => chars[n % chars.length]).join('');
  }

  function linkFor(code) { return `${location.origin}${location.pathname}#c=${code}`; }

  async function shareLink(first) {
    const code = db.adapter && db.adapter.code;
    if (!code) return;
    const link = linkFor(code);
    const q = state.settings ? name('p2') : 'o outro';
    const v = await ui.modal({
      title: first ? 'Espaço criado! 🎉' : 'Conectar o outro celular',
      body: `<p>Mande este link para ${first ? esc(q) : 'o outro celular'}. É só abrir uma vez — depois o app fica conectado.</p>
             <p class="code-box">${esc(link)}</p>
             <p class="muted small">⚠️ Quem tiver este link entra no espaço de vocês. Mande só pelo seu chat particular.</p>`,
      actions: [
        { label: navigator.share ? '📤 Compartilhar' : '📋 Copiar link', value: 'share', kind: 'primary' },
        { label: 'Fechar', value: null, kind: 'ghost' },
      ],
    });
    if (v !== 'share') return;
    try {
      if (navigator.share) await navigator.share({ title: 'Combinou', text: 'Abra para conectar o Combinou 💞', url: link });
      else { await navigator.clipboard.writeText(link); ui.toast('Link copiado!', { icon: '📋' }); }
    } catch (e) { /* cancelado */ }
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = () => reject(new Error(`Falha ao carregar ${src}`));
      document.head.appendChild(s);
    });
  }

  function screenMessage(html) {
    appEl.innerHTML = `<main class="screen screen-message">${html}</main>`;
  }

  async function startRemote() {
    screenMessage(`<div class="loading">${logo('logo logo-xl')}<p>Conectando ao espaço de vocês…</p><span class="spinner" aria-hidden="true"></span></div>`);
    try {
      if (!window.firebase) {
        await loadScript('js/vendor/firebase-app-compat.js');
        await loadScript('js/vendor/firebase-database-compat.js');
      }
    } catch (e) {
      fatal('Não consegui carregar a sincronização.', 'Confira a internet e tente de novo.');
      return false;
    }
    const adapter = CB.createFirebaseAdapter({ url: CFG.firebaseUrl, code: device.get(KEY.code), emulatorHost: CFG.emulatorHost });
    adapter.onStatus((st) => { state.sync = st; paintSync(); });
    try {
      await adapter.ready;
    } catch (e) {
      adapter.disconnect();
      const denied = /permission/i.test(String(e && (e.code || e.message)));
      fatal(denied ? 'Acesso negado ao banco.' : 'Não consegui conectar.',
        denied ? 'Confira as regras do Firebase (veja o README) ou o código do casal.' : 'Confira a internet e o endereço do Firebase em js/config.js.');
      return false;
    }
    db.use(adapter);
    return true;
  }

  function fatal(title, text) {
    screenMessage(`
      <div class="loading">
        <div class="big-emoji" aria-hidden="true">📡</div>
        <h1 class="lobby-title">${esc(title)}</h1>
        <p class="muted">${esc(text)}</p>
        <button class="btn btn-primary btn-block" id="retry">Tentar de novo</button>
        <button class="btn btn-ghost btn-block" id="change">Usar outro código</button>
      </div>`);
    appEl.querySelector('#retry').addEventListener('click', () => location.reload());
    appEl.querySelector('#change').addEventListener('click', () => { device.del(KEY.code); location.reload(); });
  }

  async function afterConnect() {
    await db.init();
    state.settings = await db.getSettings();
    db.watch('settings', async () => { state.settings = await db.getSettings(); });
    try { history.replaceState({ view: 'home', params: {} }, ''); } catch (e) { /* ok */ }
    state.guard = false;
    state.view = 'home';
    state.params = {};
    if (state.me) db.markPresence(state.me);
    await render();
    if (db.adapter.kind === 'local' && !db.adapter.persistent) {
      setTimeout(() => ui.toast('Seu navegador bloqueou o armazenamento: os dados vão sumir ao fechar a página.', { icon: '⚠️', ms: 6000 }), 900);
    }
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
    navigator.serviceWorker.register('sw.js').catch(() => { /* ok */ });
  }

  window.addEventListener('unhandledrejection', (e) => {
    const msg = (e.reason && e.reason.name === 'QuotaExceededError')
      ? 'O armazenamento do navegador está cheio.'
      : 'Algo deu errado ao salvar. Tente de novo.';
    ui.toast(msg, { icon: '⚠️', ms: 4000 });
    console.error(e.reason);
  });

  async function boot() {
    try { history.scrollRestoration = 'manual'; } catch (e) { /* ok */ }
    applyTheme();
    // link de convite: ...#c=CODIGO (guarda o código e limpa a barra de endereço)
    const m = location.hash.match(/[#&]c=([A-Za-z0-9_-]{20,})/);
    if (m) {
      device.set(KEY.code, m[1]);
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ok */ }
    }
    const me = tab.get(KEY.me);
    state.me = me === 'p1' || me === 'p2' ? me : null;
    registerServiceWorker();

    if (state.remote) {
      if (!device.get(KEY.code)) {
        state.view = 'connect';
        appEl.innerHTML = '';
        const out = await VIEWS.connect();
        appEl.innerHTML = `<main class="screen screen-connect">${out.html}</main>`;
        const root = appEl.firstElementChild;
        bindActions(root, out.actions);
        out.mount(root);
        fx.screenIn(root);
        return;
      }
      if (!(await startRemote())) return;
    } else {
      db.use(CB.createLocalAdapter());
    }
    await afterConnect();
  }

  // link do casal aberto com o app já carregado nesta aba: o navegador não recarrega sozinho
  window.addEventListener('hashchange', () => { if (/[#&]c=[A-Za-z0-9_-]{20,}/.test(location.hash)) location.reload(); });

  CB.app = { go, state, render };
  boot();
})(window.CB = window.CB || {});
