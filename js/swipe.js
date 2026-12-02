/* =========================================================================
   Combinou — pilha de cartões com gesto de arrastar
   Gestos: Pointer Events (funciona com dedo, mouse e caneta).
   Animações: GSAP (seguir o dedo, voar para fora, voltar com elástico).
   ========================================================================= */
(function (CB) {
  'use strict';

  const G = () => window.gsap;
  const STACK = 3;           // cartões visíveis na pilha
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  class SwipeDeck {
    /**
     * @param {HTMLElement} el     container da pilha
     * @param {Object} o
     *   items: [{ id, ... }]   cartões na ordem
     *   index: número          primeiro cartão ainda não respondido
     *   render(item) -> html   conteúdo do cartão
     *   onSwipe(item, liked)   quando um cartão sai
     *   onEmpty()              quando acabam os cartões
     *   onDrag(p)              -1..1 durante o arrasto (para destacar botões)
     */
    constructor(el, o) {
      this.el = el;
      this.items = o.items;
      this.index = o.index || 0;
      this.render = o.render;
      this.onSwipe = o.onSwipe || (() => {});
      this.onEmpty = o.onEmpty || (() => {});
      this.onDrag = o.onDrag || (() => {});
      this.cards = [];
      this.busy = false;
      this.build();
    }

    /* ---------- montagem ---------- */
    make(item) {
      const c = document.createElement('article');
      c.className = 'swipe-card';
      c.dataset.id = item.id;
      c.setAttribute('aria-label', item.text);
      c.innerHTML = `<div class="tint tint-like" aria-hidden="true"></div><div class="tint tint-nope" aria-hidden="true"></div>
        ${this.render(item)}
        <div class="stamp stamp-like" aria-hidden="true">Gostei</div>
        <div class="stamp stamp-nope" aria-hidden="true">Passo</div>`;
      return c;
    }

    build() {
      this.cards.forEach((c) => c.remove());
      this.cards = [];
      for (let i = 0; i < STACK; i++) {
        const it = this.items[this.index + i];
        if (!it) break;
        const c = this.make(it);
        this.el.appendChild(c);
        this.cards.push(c);
      }
      this.layout(false);
      if (G() && this.cards.length && !CB.fx.reduceMotion()) {
        G().from(this.cards.slice().reverse(), { y: 60, opacity: 0, duration: 0.55, stagger: 0.08, ease: 'power3.out' });
      }
      if (!this.items[this.index]) this.onEmpty();
    }

    pose(depth) {
      return { x: 0, y: depth * 14, rotation: 0, scale: 1 - depth * 0.05, opacity: depth >= 2 ? 0.55 : 1, zIndex: 10 - depth };
    }

    layout(animate) {
      this.cards.forEach((c, d) => {
        const p = this.pose(d);
        c.classList.toggle('is-top', d === 0);
        c.setAttribute('aria-hidden', d === 0 ? 'false' : 'true');
        if (animate && G()) G().to(c, { ...p, duration: 0.4, ease: 'power3.out' });
        else if (G()) G().set(c, p);
      });
      if (this.cards[0]) this.bind(this.cards[0]);
    }

    /* ---------- gesto ---------- */
    bind(card) {
      if (card._bound) return;
      card._bound = true;
      let sx = 0, sy = 0, dx = 0, dy = 0, lx = 0, lt = 0, vx = 0, pid = null, dragging = false;

      const down = (e) => {
        if (this.busy || card !== this.cards[0]) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        dragging = true; pid = e.pointerId;
        try { card.setPointerCapture(pid); } catch (_) { /* ok */ }
        sx = lx = e.clientX; sy = e.clientY; lt = performance.now(); vx = 0; dx = dy = 0;
        if (G()) G().killTweensOf(card);
        card.classList.add('dragging');
      };
      const move = (e) => {
        if (!dragging || e.pointerId !== pid) return;
        dx = e.clientX - sx; dy = e.clientY - sy;
        const now = performance.now();
        const dt = now - lt;
        if (dt > 0) vx = 0.7 * ((e.clientX - lx) / dt) + 0.3 * vx;
        lx = e.clientX; lt = now;
        this.track(card, dx, dy);
      };
      const up = (e) => {
        if (!dragging || e.pointerId !== pid) return;
        dragging = false;
        card.classList.remove('dragging');
        const w = this.el.clientWidth || 320;
        const thr = Math.min(110, w * 0.26);
        const fast = Math.abs(vx) > 0.55 && Math.abs(dx) > 28;
        if (dx > thr || (fast && vx > 0)) this.fly(card, 1, dy);
        else if (dx < -thr || (fast && vx < 0)) this.fly(card, -1, dy);
        else this.snapBack(card);
      };
      card.addEventListener('pointerdown', down);
      card.addEventListener('pointermove', move);
      card.addEventListener('pointerup', up);
      card.addEventListener('pointercancel', up);
      card.addEventListener('lostpointercapture', up);
    }

    track(card, dx, dy) {
      const w = this.el.clientWidth || 320;
      const p = clamp(dx / (w * 0.26), -1, 1);
      if (G()) G().set(card, { x: dx, y: dy * 0.4, rotation: (dx / w) * 16 });
      card.style.setProperty('--lk', Math.max(0, p).toFixed(3));
      card.style.setProperty('--np', Math.max(0, -p).toFixed(3));
      const next = this.cards[1];
      if (next && G()) {
        const a = Math.abs(p);
        G().set(next, { scale: 0.95 + 0.05 * a, y: 14 - 14 * a });
      }
      this.onDrag(p);
    }

    snapBack(card) {
      card.style.setProperty('--lk', 0);
      card.style.setProperty('--np', 0);
      this.onDrag(0);
      if (G()) G().to(card, { x: 0, y: 0, rotation: 0, duration: 0.6, ease: 'elastic.out(1, 0.55)' });
      const next = this.cards[1];
      if (next && G()) G().to(next, { ...this.pose(1), duration: 0.4, ease: 'power3.out' });
    }

    fly(card, dir, dy = 0) {
      const item = this.items[this.index];
      if (!item) return;
      this.busy = true;
      card.style.setProperty(dir > 0 ? '--lk' : '--np', 1);
      card.style.setProperty(dir > 0 ? '--np' : '--lk', 0);
      card.classList.remove('is-top');
      card.style.pointerEvents = 'none';
      if (navigator.vibrate) navigator.vibrate(12);
      this.onDrag(0);

      const w = Math.max(window.innerWidth, 400);
      const done = () => card.remove();
      if (G()) {
        G().to(card, {
          x: dir * (w * 1.1), y: dy * 0.4 + 40, rotation: dir * 26, opacity: 0.9,
          duration: 0.45, ease: 'power2.out', onComplete: done,
        });
      } else done();

      this.cards.shift();
      this.index += 1;
      const nextItem = this.items[this.index + STACK - 1];
      if (nextItem) {
        const c = this.make(nextItem);
        this.el.appendChild(c);
        if (G()) G().set(c, { ...this.pose(STACK - 1), y: (STACK) * 14, opacity: 0 });
        this.cards.push(c);
      }
      this.layout(true);
      setTimeout(() => { this.busy = false; }, 170);

      this.onSwipe(item, dir > 0);
      if (!this.items[this.index]) setTimeout(() => this.onEmpty(), 320);
    }

    /* ---------- botões ---------- */
    swipe(liked) {
      const card = this.cards[0];
      if (!card || this.busy) return;
      const dir = liked ? 1 : -1;
      if (G() && !CB.fx.reduceMotion()) {
        this.busy = true;
        card.style.setProperty(liked ? '--lk' : '--np', 1);
        G().to(card, {
          x: dir * 26, rotation: dir * 4, duration: 0.12, ease: 'power1.out',
          onComplete: () => { this.busy = false; this.fly(card, dir, 0); },
        });
      } else this.fly(card, dir, 0);
    }

    /** Traz de volta o cartão anterior (desfazer). */
    undo(liked) {
      if (this.busy || this.index <= 0) return false;
      this.index -= 1;
      const item = this.items[this.index];
      const c = this.make(item);
      this.el.appendChild(c);
      this.cards.unshift(c);
      while (this.cards.length > STACK) this.cards.pop().remove();
      const dir = liked ? 1 : -1;
      const w = Math.max(window.innerWidth, 400);
      if (G()) G().set(c, { x: dir * w, y: 40, rotation: dir * 26, zIndex: 20 });
      this.layout(true);
      return true;
    }

    get current() { return this.items[this.index] || null; }
  }

  CB.SwipeDeck = SwipeDeck;
})(window.CB = window.CB || {});
